import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 1 Go (1 073 741 824 octets)
const RECOMMENDED_CHUNK_BYTES = 4 * 1024 * 1024; // 4 Mo par morceau (compatible Cloud Run HTTP/1.1 32 Mo)
const MAX_CHUNK_BYTES = 16 * 1024 * 1024;

const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const TMP_DIR = path.resolve(UPLOADS_DIR, '.tmp');
const FIREBASE_CONFIG_PATH = path.resolve(ROOT_DIR, 'firebase-applet-config.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

interface FirebaseAppletConfig {
  projectId: string;
}

const firebaseConfig = JSON.parse(
  fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8')
) as FirebaseAppletConfig;

interface VerifiedTokenUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache = { certs: {}, expiresAtMs: 0 };

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certCache.expiresAtMs && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Impossible de récupérer les certificats Firebase Auth.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  certCache = {
    certs,
    expiresAtMs: Date.now() + Math.max(60, ttlSec) * 1000,
  };
  return certs;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(authHeader?: string): Promise<VerifiedTokenUser> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Jeton d’authentification manquant.');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Format de jeton invalide.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algorithme ou identifiant de clé invalide.');
  }

  let certs = await getGooglePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    certCache.expiresAtMs = 0;
    certs = await getGooglePublicCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Certificat de signature introuvable.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(cert, base64UrlToBuffer(sigB64));
  if (!signatureValid) {
    throw new Error('Signature du jeton invalide.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Session expirée. Veuillez réessayer.');
  }
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error('Audience du jeton invalide.');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) {
    throw new Error('Émetteur du jeton invalide.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Identifiant utilisateur manquant dans le jeton.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Adresse e-mail non vérifiée.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: true,
  };
}

function isSafeFileId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{8,128}$/.test(id);
}

function sanitizeFilename(name: string): string {
  const cleaned = path.basename(String(name || 'fichier')).replace(/[\r\n\0]/g, '').trim();
  return (cleaned || 'fichier').slice(0, 160);
}

function sanitizeMimeType(mime: string): string {
  const cleaned = String(mime || 'application/octet-stream')
    .replace(/[\r\n\0]/g, '')
    .trim()
    .slice(0, 128);
  return cleaned || 'application/octet-stream';
}

function isDangerousInlineType(mime: string, filename: string): boolean {
  const lowerMime = mime.toLowerCase();
  const lowerName = filename.toLowerCase();
  if (
    lowerMime.includes('html') ||
    lowerMime.includes('svg') ||
    lowerMime.includes('javascript') ||
    lowerMime.includes('xml')
  ) {
    return true;
  }
  return /\.(html?|svg|js|mjs|xhtml|xml)$/i.test(lowerName);
}

interface UploadSession {
  fileId: string;
  ownerUid: string;
  name: string;
  type: string;
  declaredSize: number;
  receivedBytes: number;
  createdAt: number;
}

interface StoredFileMeta {
  id: string;
  ownerUid: string;
  name: string;
  type: string;
  size: number;
  createdAt: number;
}

async function createAppServer() {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);

  const jsonParser = express.json({ limit: '1mb' });

  app.get('/api/files/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      maxFileBytes: MAX_FILE_BYTES,
      recommendedChunkBytes: RECOMMENDED_CHUNK_BYTES,
    });
  });

  // 1. Initialisation d'un transfert de fichier (jusqu'à 1 Go)
  app.post('/api/files/init', jsonParser, async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseIdToken(req.headers.authorization);
      const body = (req.body || {}) as { name?: unknown; type?: unknown; size?: unknown };
      const size = Number(body.size);

      if (!Number.isFinite(size) || size < 0 || size > MAX_FILE_BYTES) {
        res.status(413).json({
          error: 'La taille du fichier dépasse la limite autorisée de 1 Go (1 073 741 824 octets).',
        });
        return;
      }

      const name = sanitizeFilename(String(body.name || 'fichier'));
      const type = sanitizeMimeType(String(body.type || 'application/octet-stream'));
      const fileId = `f_${crypto.randomUUID().replace(/-/g, '')}`;

      const partPath = path.join(TMP_DIR, `${fileId}.part`);
      const sessionPath = path.join(TMP_DIR, `${fileId}.session.json`);
      fs.writeFileSync(partPath, Buffer.alloc(0));

      const session: UploadSession = {
        fileId,
        ownerUid: user.uid,
        name,
        type,
        declaredSize: Math.round(size),
        receivedBytes: 0,
        createdAt: Date.now(),
      };
      fs.writeFileSync(sessionPath, JSON.stringify(session));

      res.json({
        fileId,
        chunkSize: RECOMMENDED_CHUNK_BYTES,
        maxFileBytes: MAX_FILE_BYTES,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Échec initialisation upload.';
      res.status(401).json({ error: message });
    }
  });

  // 2. Réception en streaming d'un morceau binaire
  app.put('/api/files/upload/:fileId/chunk', async (req: Request, res: Response) => {
    let user: VerifiedTokenUser;
    try {
      user = await verifyFirebaseIdToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Non autorisé.' });
      return;
    }

    const fileId = String(req.params.fileId || '');
    if (!isSafeFileId(fileId)) {
      res.status(400).json({ error: 'Identifiant de fichier invalide.' });
      return;
    }

    const sessionPath = path.join(TMP_DIR, `${fileId}.session.json`);
    const partPath = path.join(TMP_DIR, `${fileId}.part`);
    if (!fs.existsSync(sessionPath) || !fs.existsSync(partPath)) {
      res.status(404).json({ error: 'Session de transfert introuvable ou expirée.' });
      return;
    }

    const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8')) as UploadSession;
    if (session.ownerUid !== user.uid) {
      res.status(403).json({ error: 'Accès refusé sur cette session de transfert.' });
      return;
    }

    const offsetParam = req.query.offset ?? req.headers['x-chunk-offset'] ?? '0';
    const offset = Number(offsetParam);
    if (!Number.isInteger(offset) || offset < 0 || offset > MAX_FILE_BYTES) {
      res.status(400).json({ error: 'Offset de morceau invalide.' });
      return;
    }

    let chunkBytes = 0;
    let aborted = false;

    const writeStream = fs.createWriteStream(partPath, {
      flags: 'r+',
      start: offset,
    });

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      chunkBytes += chunk.length;
      if (chunkBytes > MAX_CHUNK_BYTES || offset + chunkBytes > MAX_FILE_BYTES) {
        aborted = true;
        req.destroy();
        writeStream.destroy();
        if (!res.headersSent) {
          res.status(413).json({ error: 'Limite de taille (1 Go) dépassée.' });
        }
      }
    });

    req.pipe(writeStream);

    writeStream.on('finish', () => {
      if (aborted) return;
      session.receivedBytes = Math.max(session.receivedBytes, offset + chunkBytes);
      fs.writeFileSync(sessionPath, JSON.stringify(session));
      res.json({ ok: true, receivedBytes: session.receivedBytes });
    });

    writeStream.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      if (!res.headersSent) {
        res.status(500).json({ error: `Erreur écriture disque : ${err.message}` });
      }
    });

    req.on('error', (err) => {
      if (aborted) return;
      aborted = true;
      writeStream.destroy();
      if (!res.headersSent) {
        res.status(400).json({ error: `Flux interrompu : ${err.message}` });
      }
    });
  });

  // 3. Finalisation du transfert
  app.post('/api/files/complete/:fileId', jsonParser, async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseIdToken(req.headers.authorization);
      const fileId = String(req.params.fileId || '');
      if (!isSafeFileId(fileId)) {
        res.status(400).json({ error: 'Identifiant de fichier invalide.' });
        return;
      }

      const sessionPath = path.join(TMP_DIR, `${fileId}.session.json`);
      const partPath = path.join(TMP_DIR, `${fileId}.part`);
      if (!fs.existsSync(sessionPath) || !fs.existsSync(partPath)) {
        res.status(404).json({ error: 'Session de transfert introuvable.' });
        return;
      }

      const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8')) as UploadSession;
      if (session.ownerUid !== user.uid) {
        res.status(403).json({ error: 'Accès refusé.' });
        return;
      }

      const stats = fs.statSync(partPath);
      if (stats.size > MAX_FILE_BYTES) {
        fs.rmSync(partPath, { force: true });
        fs.rmSync(sessionPath, { force: true });
        res.status(413).json({ error: 'Fichier supérieur à 1 Go refusé.' });
        return;
      }

      const finalBinPath = path.join(UPLOADS_DIR, `${fileId}.bin`);
      const finalMetaPath = path.join(UPLOADS_DIR, `${fileId}.meta.json`);
      fs.renameSync(partPath, finalBinPath);

      const meta: StoredFileMeta = {
        id: fileId,
        ownerUid: user.uid,
        name: session.name,
        type: session.type,
        size: stats.size,
        createdAt: Date.now(),
      };
      fs.writeFileSync(finalMetaPath, JSON.stringify(meta));
      fs.rmSync(sessionPath, { force: true });

      res.json({
        id: fileId,
        name: meta.name,
        type: meta.type,
        size: meta.size,
        url: `/api/files/${fileId}`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la finalisation du fichier.',
      });
    }
  });

  // 4. Téléchargement / Lecture en streaming avec support HTTP Range (206 Partial Content)
  app.get('/api/files/:fileId', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!isSafeFileId(fileId)) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }

    const binPath = path.join(UPLOADS_DIR, `${fileId}.bin`);
    const metaPath = path.join(UPLOADS_DIR, `${fileId}.meta.json`);
    if (!fs.existsSync(binPath) || !fs.existsSync(metaPath)) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
    const stats = fs.statSync(binPath);
    const totalSize = stats.size;
    const forceDownload =
      req.query.download === '1' || isDangerousInlineType(meta.type, meta.name);
    const disposition = forceDownload ? 'attachment' : 'inline';
    const encodedName = encodeURIComponent(meta.name);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${meta.name.replace(/"/g, '_')}"; filename*=UTF-8''${encodedName}`
    );
    res.setHeader('Content-Type', meta.type || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    const rangeHeader = req.headers.range;
    if (rangeHeader && totalSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
        if (start >= 0 && start <= end && end < totalSize) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(binPath, { start, end }).pipe(res);
          return;
        }
      }
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(binPath).pipe(res);
  });

  // 5. Suppression d'un fichier (propriétaire ou administrateur initial)
  app.delete('/api/files/:fileId', async (req: Request, res: Response) => {
    try {
      const user = await verifyFirebaseIdToken(req.headers.authorization);
      const fileId = String(req.params.fileId || '');
      if (!isSafeFileId(fileId)) {
        res.status(400).json({ error: 'Identifiant invalide.' });
        return;
      }

      const binPath = path.join(UPLOADS_DIR, `${fileId}.bin`);
      const metaPath = path.join(UPLOADS_DIR, `${fileId}.meta.json`);
      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Fichier introuvable.' });
        return;
      }

      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
      const isBootstrapAdmin = user.email.toLowerCase() === 'nhrdigitalagency@gmail.com';
      if (meta.ownerUid !== user.uid && !isBootstrapAdmin) {
        res.status(403).json({ error: 'Vous ne pouvez pas supprimer ce fichier.' });
        return;
      }

      fs.rmSync(binPath, { force: true });
      fs.rmSync(metaPath, { force: true });
      res.json({ ok: true });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Non autorisé.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`WELLBORNE FLOW server listening on http://0.0.0.0:${PORT}`);
  });
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 60000;
  httpServer.keepAliveTimeout = 65000;
}

createAppServer().catch((err) => {
  console.error('Failed to start WELLBORNE FLOW server:', err);
  process.exit(1);
});
