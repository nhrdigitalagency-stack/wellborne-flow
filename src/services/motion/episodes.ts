import type { MotionEpisode, ResolvedSceneAtTime } from './types';

export const MOTION_EPISODES: MotionEpisode[] = [
  // =========================================================================
  // COLLABORATEUR — 19 ÉPISODES (TOUTES LES FONCTIONNALITÉS SANS EXCEPTION)
  // =========================================================================
  {
    id: 'compte-et-tableau-de-bord',
    number: '01',
    scope: 'employee',
    title: 'Inscription, connexion et tableau de bord',
    shortTitle: 'Connexion & tableau de bord',
    summary:
      'Créer son compte, vérifier son e-mail, accéder à l’accueil et personnaliser ses widgets.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'e1-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 01 · Collaborateur',
        headline: 'Démarrer sur WELLBORNE FLOW',
        body: 'De l’inscription à votre tableau de bord quotidien personnalisé.',
        voiceOver:
          'Bienvenue sur Wellborne Flow. Voici comment activer votre compte et utiliser votre tableau de bord dès le premier jour.',
        accentHex: '#3578C8',
      },
      {
        id: 'e1-nav',
        label: 'Tableau de bord',
        durationSec: 7.5,
        visualType: 'sidebar_overview',
        kicker: 'Accès sécurisé',
        headline: 'Validez votre e-mail puis ouvrez votre espace',
        body: 'Une fois votre compte activé par l’administrateur, tous vos indicateurs et raccourcis s’affichent au même endroit.',
        voiceOver:
          'Après inscription et vérification de votre adresse e-mail, l’administrateur active votre accès. Le menu gauche donne accès à toutes vos rubriques.',
        accentHex: '#3578C8',
      },
      {
        id: 'e1-outro',
        label: 'Widgets & repères',
        durationSec: 6,
        visualType: 'outro_checklist',
        kicker: 'Personnalisation',
        headline: 'Organisez vos blocs selon vos priorités',
        body: 'Réorganisez les widgets du tableau de bord pour voir en priorité vos tâches du jour et vos retards.',
        voiceOver:
          'Vous pouvez réorganiser les widgets du tableau de bord pour afficher en premier vos priorités du jour, vos missions en attente et votre progression.',
        accentHex: '#16A36A',
        bullets: [
          'Compte créé et e-mail vérifié',
          'Activation confirmée par l’admin',
          'Widgets personnalisables sur l’accueil',
        ],
      },
    ],
  },
  {
    id: 'recherche-globale-et-theme',
    number: '02',
    scope: 'employee',
    title: 'Recherche globale, codes et mode sombre',
    shortTitle: 'Recherche & mode sombre',
    summary:
      'Retrouver instantanément une tâche, mission ou client par mot-clé et ajuster l’affichage.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#172D4D',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.6,
    scenes: [
      {
        id: 'e2-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 02 · Navigation',
        headline: 'Recherche globale et confort visuel',
        body: 'Retrouvez n’importe quel dossier depuis la barre supérieure.',
        voiceOver:
          'Gagnez du temps chaque jour grâce à la recherche globale et au mode clair ou sombre.',
        accentHex: '#172D4D',
      },
      {
        id: 'e2-search',
        label: 'Barre supérieure',
        durationSec: 7,
        visualType: 'task_progress_board',
        kicker: 'En haut de chaque écran',
        headline: 'Filtrez par titre, code tâche ou client',
        body: 'Saisissez un mot-clé, un code WB ou un nom de client pour filtrer instantanément vos tâches et missions.',
        voiceOver:
          'Tapez un mot-clé, un code tâche ou le nom d’un client dans la barre de recherche. Les résultats s’affichent en direct dans toutes vos listes.',
        accentHex: '#3578C8',
      },
      {
        id: 'e2-outro',
        label: 'Confort visuel',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Outils permanents',
        headline: 'Créez, recherchez et changez de thème en un clic',
        body: 'Le bouton Soleil/Lune et le bouton Nouvelle tâche restent accessibles partout.',
        voiceOver:
          'Depuis la même barre supérieure, basculez entre le mode clair et le mode sombre ou ouvrez immédiatement la création d’une tâche.',
        accentHex: '#172D4D',
        bullets: [
          'Recherche insensible aux accents',
          'Filtre par code WB ou client',
          'Bascule mode clair / sombre',
        ],
      },
    ],
  },
  {
    id: 'creer-tache-complete',
    number: '03',
    scope: 'employee',
    title: 'Créer une tâche complète et des sous-tâches',
    shortTitle: 'Créer une tâche',
    summary:
      'Renseigner titre, client, code structuré, priorité, échéance, étiquettes, fichiers et étapes.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#2563EB',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'e3-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 03 · Tâches',
        headline: 'Créer une tâche complète',
        body: 'Toutes les informations utiles réunies en un seul formulaire.',
        voiceOver:
          'Voyons comment créer une tâche précise, bien classée et prête à être suivie.',
        accentHex: '#2563EB',
      },
      {
        id: 'e3-form',
        label: 'Formulaire',
        durationSec: 8,
        visualType: 'task_creation_flow',
        kicker: 'Nouvelle tâche',
        headline: 'Titre, client, priorité, dates et étiquettes',
        body: 'Associez un client, un code structuré, choisissez le niveau de priorité et ajoutez vos pièces jointes.',
        voiceOver:
          'Renseignez un titre concret, le client concerné, la priorité et les dates de planification et d’échéance. Ajoutez vos étiquettes et documents utiles.',
        accentHex: '#2563EB',
      },
      {
        id: 'e3-outro',
        label: 'Brouillon ou publication',
        durationSec: 6,
        visualType: 'outro_checklist',
        kicker: 'Visibilité',
        headline: 'Découpez en sous-tâches et choisissez la visibilité',
        body: 'Enregistrez en brouillon privé ou publiez directement dans l’Espace commun.',
        voiceOver:
          'Ajoutez des sous-tâches pour activer la progression automatique, puis choisissez de garder la tâche en brouillon privé ou de la publier dans l’espace commun.',
        accentHex: '#16A36A',
        bullets: [
          'Code tâche structuré et client lié',
          'Sous-tâches pour calcul automatique',
          'Brouillon privé ou publiée',
        ],
      },
    ],
  },
  {
    id: 'mes-taches-et-acceptation',
    number: '04',
    scope: 'employee',
    title: 'Gérer Mes tâches et accepter une tâche attribuée',
    shortTitle: 'Mes tâches & acceptation',
    summary:
      'Basculer entre Tableau, Cartes et Kanban, filtrer finement et accepter ou refuser une tâche attribuée.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#16A36A',
    thumbnailSceneIndex: 2,
    thumbnailProgress: 0.72,
    scenes: [
      {
        id: 'e4-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 04 · Mes tâches',
        headline: 'Gérer et accepter ses tâches',
        body: 'Vues multiples, filtres combinés et réponse immédiate aux attributions.',
        voiceOver:
          'Dans Mes tâches, organisez votre travail en tableau, cartes ou kanban, et répondez rapidement aux tâches qui vous sont attribuées.',
        accentHex: '#16A36A',
      },
      {
        id: 'e4-views',
        label: 'Vues & filtres',
        durationSec: 7,
        visualType: 'task_progress_board',
        kicker: 'Organisation',
        headline: 'Tableau, Cartes, Kanban et filtres combinés',
        body: 'Croisez statut, priorité, département, client, règlement et étiquettes personnalisées.',
        voiceOver:
          'Alternez entre la vue Tableau, Cartes ou Kanban et combinez les filtres par statut, priorité, client, règlement et étiquettes.',
        accentHex: '#2563EB',
      },
      {
        id: 'e4-accept',
        label: 'Accepter / Refuser',
        durationSec: 8,
        visualType: 'mission_accept_split',
        kicker: 'Tâche attribuée',
        headline: 'Acceptez pour démarrer ou refusez avec motif',
        body: 'Un clic sur « Accepter » passe la tâche en vert « En cours » et notifie l’émetteur. Un refus motivé transmet une alerte rouge.',
        voiceOver:
          'Lorsqu’un responsable vous attribue une tâche directe, cliquez sur Accepter dans Mes tâches ou dans la fiche détaillée. Elle passe aussitôt en vert En cours et prévient votre responsable. En cas d’empêchement, utilisez Refuser avec un motif précis.',
        accentHex: '#16A36A',
      },
      {
        id: 'e4-outro',
        label: 'À retenir',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Traçabilité claire',
        headline: 'Chaque attribution reçoit une réponse visible',
        body: 'L’émetteur sait immédiatement si la tâche est prise en charge ou à réaffecter.',
        voiceOver:
          'En acceptant ou refusant clairement chaque tâche attribuée, l’équipe garde une organisation transparente et à jour.',
        accentHex: '#16A36A',
        bullets: [
          'Accepter : passe au statut En cours',
          'Refuser : motif obligatoire transmis',
          'Notifications verte ou rouge automatiques',
        ],
      },
    ],
  },
  {
    id: 'execution-double-validation',
    number: '05',
    scope: 'employee',
    title: 'Sous-tâches, commentaires et validation (1/2 → 2/2)',
    shortTitle: 'Exécution & validation 1/2',
    summary:
      'Mettre à jour l’avancement, commenter, ajouter des fichiers et soumettre la 1ère validation.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#0D9488',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.72,
    scenes: [
      {
        id: 'e5-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 05 · Validation',
        headline: 'Exécuter et valider son travail (1/2)',
        body: 'Comprendre la progression et le circuit de double validation.',
        voiceOver:
          'Une fois le travail terminé, soumettez votre première validation pour permettre la clôture finale par l’administration.',
        accentHex: '#0D9488',
      },
      {
        id: 'e5-flow',
        label: 'Circuit 2 étapes',
        durationSec: 8,
        visualType: 'validation_2step_flow',
        kicker: 'Contrôle qualité',
        headline: 'Vous validez 1/2, l’administrateur finalise 2/2',
        body: 'Ajoutez une note de livrable lors de la soumission. L’administrateur archive ensuite avec le statut Soldé ou Non soldé.',
        voiceOver:
          'Cochez vos sous-tâches puis cliquez sur Valider mon travail un sur deux avec une note récapitulative. L’administrateur effectue ensuite la deuxième validation finale et renseigne le statut Soldé ou Non soldé.',
        accentHex: '#0D9488',
      },
      {
        id: 'e5-outro',
        label: 'Points clés',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Historique complet',
        headline: 'Commentaires et pièces jointes conservés',
        body: 'En cas de demande de corrections, une alerte rouge indique précisément les ajustements attendus.',
        voiceOver:
          'Toutes vos notes, pièces jointes et observations de correction restent visibles dans la fiche de la tâche.',
        accentHex: '#16A36A',
        bullets: [
          'Progression auto via sous-tâches',
          '1ère validation (1/2) avec note',
          '2ème validation (2/2) par l’admin',
        ],
      },
    ],
  },
  {
    id: 'espace-commun',
    number: '06',
    scope: 'employee',
    title: 'Espace commun et travail collectif',
    shortTitle: 'Espace commun',
    summary:
      'Consulter toutes les tâches publiées de l’entreprise, suivre l’avancement et commenter.',
    category: 'communication',
    audience: 'Collaborateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.55,
    scenes: [
      {
        id: 'e6-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 06 · Transparence',
        headline: 'Travailler avec l’Espace commun',
        body: 'Visualisez les tâches publiées par toute l’équipe.',
        voiceOver:
          'L’Espace commun rassemble toutes les tâches publiées afin de faciliter la coordination entre services.',
        accentHex: '#3578C8',
      },
      {
        id: 'e6-board',
        label: 'Consultation',
        durationSec: 7,
        visualType: 'sidebar_overview',
        kicker: 'Lecture & commentaires',
        headline: 'Suivez les projets partagés sans risque d’erreur',
        body: 'Consultez l’état et laissez un commentaire utile ; seul le propriétaire ou l’administrateur peut modifier la tâche.',
        voiceOver:
          'Vous pouvez suivre l’avancement de vos collègues et laisser des commentaires. Pour éviter toute modification involontaire, seul le propriétaire ou l’administrateur peut éditer une tâche.',
        accentHex: '#3578C8',
      },
      {
        id: 'e6-outro',
        label: 'À retenir',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Coordination fluide',
        headline: 'Moins de relances, plus de clarté',
        body: 'Les tâches en brouillon restent strictement privées tant que vous ne les publiez pas.',
        voiceOver:
          'Publiez uniquement les tâches prêtes à être partagées : vos brouillons restent privés.',
        accentHex: '#16A36A',
        bullets: [
          'Visibilité des tâches publiées',
          'Commentaires collaboratifs ouverts',
          'Modification réservée au propriétaire',
        ],
      },
    ],
  },
  {
    id: 'missions-et-couleurs',
    number: '07',
    scope: 'employee',
    title: 'Missions : accepter, refuser et code couleur',
    shortTitle: 'Missions & couleurs',
    summary:
      'Lire immédiatement l’état des messages de mission et gérer sa propre affectation indépendante.',
    category: 'missions',
    audience: 'Collaborateurs & responsables',
    accentHex: '#16A36A',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.72,
    scenes: [
      {
        id: 'e7-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 07 · Missions',
        headline: 'Missions et couleurs des messages',
        body: 'Un repère visuel instantané à chaque changement de statut.',
        voiceOver:
          'Lorsqu’une mission vous est affectée, la couleur du message change à chaque étape clé.',
        accentHex: '#16A36A',
      },
      {
        id: 'e7-colors',
        label: 'Code couleur',
        durationSec: 9,
        visualType: 'mission_color_states',
        kicker: 'Changement de couleur',
        headline: 'Bleu, Vert, Rouge, Sarcelle : repères immédiats',
        body: 'Bleu pour une affectation reçue, vert pour acceptée ou validée, rouge pour refus ou corrections, sarcelle pour travail soumis.',
        voiceOver:
          'Bleu lors de l’affectation. Vert lorsque vous acceptez ou lors de la validation finale. Rouge en cas de refus ou de corrections demandées. Sarcelle quand votre travail est soumis.',
        accentHex: '#2563EB',
      },
      {
        id: 'e7-accept',
        label: 'Action',
        durationSec: 7.5,
        visualType: 'mission_accept_split',
        kicker: 'Affectation indépendante',
        headline: 'Accepter crée automatiquement votre tâche dédiée',
        body: 'Votre progression est strictement indépendante de celle des autres collaborateurs de la même mission.',
        voiceOver:
          'En cliquant sur Accepter dans Mes missions, votre tâche personnelle liée est créée automatiquement avec sa propre checklist et ses pièces jointes.',
        accentHex: '#16A36A',
      },
      {
        id: 'e7-outro',
        label: 'Synthèse',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Cycle complet',
        headline: 'Suivez chaque mission du début à l’archivage',
        body: 'Utilisez les filtres Toutes, En attente, Acceptées et Refusées.',
        voiceOver:
          'Filtrez facilement vos missions en attente de réponse et suivez chacune jusqu’à la validation finale.',
        accentHex: '#0D9488',
        bullets: [
          'Bleu : Mission affectée',
          'Vert : Mission acceptée / approuvée',
          'Rouge : Refus / corrections',
          'Sarcelle : Travail soumis',
        ],
      },
    ],
  },
  {
    id: 'planning-personnel',
    number: '08',
    scope: 'employee',
    title: 'Planning personnel (semaine et mois)',
    shortTitle: 'Planning personnel',
    summary:
      'Visualiser ses tâches planifiées et ses échéances sur une grille hebdomadaire ou mensuelle.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#0284C7',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'e8-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 08 · Calendrier',
        headline: 'Anticiper grâce au Planning',
        body: 'Toutes vos dates clés organisées en vue semaine ou mois.',
        voiceOver:
          'Le planning personnel transforme automatiquement vos tâches et missions en calendrier visuel.',
        accentHex: '#0284C7',
      },
      {
        id: 'e8-cal',
        label: 'Grille calendrier',
        durationSec: 7.5,
        visualType: 'calendar_grid_view',
        kicker: 'Vue semaine & mois',
        headline: 'Repérez vos échéances et équilibrez votre charge',
        body: 'Naviguez d’une semaine ou d’un mois à l’autre et ouvrez n’importe quelle tâche directement depuis sa case.',
        voiceOver:
          'Basculez entre la vue semaine et la vue mois. Les retards et priorités urgentes ressortent clairement pour réorganiser vos journées.',
        accentHex: '#0284C7',
      },
      {
        id: 'e8-outro',
        label: 'Conseil pratique',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Planification fluide',
        headline: 'Préparez votre semaine en deux minutes',
        body: 'Les tâches planifiées depuis le rappel de 20h00 apparaissent aussitôt dans le jour suivant.',
        voiceOver:
          'Cliquez sur une tâche du calendrier pour ajuster sa date planifiée ou vérifier ses sous-tâches.',
        accentHex: '#16A36A',
        bullets: [
          'Navigation semaine / mois',
          'Échéances et retards visibles',
          'Accès direct à la fiche tâche',
        ],
      },
    ],
  },
  {
    id: 'bilan-journalier-15h30',
    number: '09',
    scope: 'employee',
    title: 'Remplir le bilan journalier de 15h30',
    shortTitle: 'Bilan 15h30',
    summary:
      'Documenter concrètement les réalisations du jour, tâches travaillées, blocages et plan de demain.',
    category: 'routine',
    audience: 'Collaborateurs',
    accentHex: '#0284C7',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.6,
    scenes: [
      {
        id: 'e9-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 09 · Bilan quotidien',
        headline: 'Votre bilan journalier de 15h30',
        body: 'Valorisez vos réalisations concrètes en quelques minutes.',
        voiceOver:
          'Chaque jour à 15 heures 30, Wellborne Flow vous invite à enregistrer un bilan simple et concret de vos travaux.',
        accentHex: '#0284C7',
      },
      {
        id: 'e9-form',
        label: 'Saisie du bilan',
        durationSec: 7.5,
        visualType: 'task_creation_flow',
        kicker: 'Menu Bilan 15h30',
        headline: 'Réalisations, tâches liées, blocages et suite',
        body: 'Sélectionnez les tâches travaillées, notez vos résultats, signalez un blocage éventuel et préparez la suite.',
        voiceOver:
          'Dans le menu Bilan 15h30, résumez ce que vous avez accompli, associez les tâches concernées, signalez tout blocage et indiquez le temps passé.',
        accentHex: '#0284C7',
      },
      {
        id: 'e9-outro',
        label: 'Utilité',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Suivi simplifié',
        headline: 'Un suivi transparent avec votre responsable',
        body: 'Les bilans enregistrés restent consultables dans votre historique et alimentent le pilotage.',
        voiceOver:
          'Votre bilan est enregistré instantanément, ce qui évite les longs comptes-rendus manuels en fin de semaine.',
        accentHex: '#16A36A',
        bullets: [
          'Travaux accomplis clairement listés',
          'Blocages remontés rapidement',
          'Temps passé et plan du lendemain',
        ],
      },
    ],
  },
  {
    id: 'rappels-15h30-20h-21h',
    number: '10',
    scope: 'employee',
    title: 'Notifications et rappels : 15h30, 20h00 et 21h00',
    shortTitle: 'Rappels & notifications',
    summary:
      'Maîtriser les 3 rendez-vous quotidiens Africa/Douala, le son pop-up et les notifications push.',
    category: 'routine',
    audience: 'Collaborateurs',
    accentHex: '#4F46E5',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.68,
    scenes: [
      {
        id: 'e10-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 10 · Notifications',
        headline: '15h30, 20h00 et 21h00 : votre rythme',
        body: 'Trois rappels automatiques sur le fuseau Africa/Douala.',
        voiceOver:
          'Voici comment fonctionnent vos trois rappels quotidiens et le centre de notifications.',
        accentHex: '#4F46E5',
      },
      {
        id: 'e10-timeline',
        label: 'Les 3 horaires',
        durationSec: 9,
        visualType: 'daily_rhythm_timeline',
        kicker: 'Africa / Douala',
        headline: 'Chaque horaire a une couleur et un objectif',
        body: '15h30 bleu ciel pour le bilan, 20h00 indigo pour noter les tâches du lendemain, 21h00 ambre pour les tâches non soldées.',
        voiceOver:
          '15 heures 30 en bleu ciel : bilan des travaux. 20 heures en indigo : noter les tâches à faire le lendemain. 21 heures en ambre : rappel des tâches du jour non soldées.',
        accentHex: '#0284C7',
      },
      {
        id: 'e10-stack',
        label: 'Centre & Push',
        durationSec: 7,
        visualType: 'notification_stack',
        kicker: 'Action immédiate',
        headline: 'Cliquez sur une alerte pour ouvrir la bonne page',
        body: 'Activez ou coupez le son pop-up et autorisez les notifications push de votre navigateur.',
        voiceOver:
          'Depuis le centre de notifications, filtrez les non lues, activez le son pop-up et enregistrez votre appareil pour les alertes push navigateur.',
        accentHex: '#D97706',
      },
      {
        id: 'e10-outro',
        label: 'À retenir',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Zéro oubli',
        headline: 'Restez informé sans surcharge',
        body: 'Chaque notification renvoie directement à l’écran concerné.',
        voiceOver:
          'Un simple clic sur une alerte vous ouvre directement le bilan, le formulaire de demain ou la tâche à régulariser.',
        accentHex: '#16A36A',
        bullets: [
          '15h30 · Bilan journalier',
          '20h00 · Planification de demain',
          '21h00 · Contrôle non soldées',
        ],
      },
    ],
  },
  {
    id: 'messagerie-interne-complete',
    number: '11',
    scope: 'employee',
    title: 'Messagerie interne et pièces jointes',
    shortTitle: 'Messagerie interne',
    summary:
      'Écrire dans le canal Général, envoyer des messages directs, partager des fichiers et rechercher.',
    category: 'communication',
    audience: 'Collaborateurs',
    accentHex: '#128C7E',
    thumbnailSceneIndex: 2,
    thumbnailProgress: 0.7,
    scenes: [
      {
        id: 'e11-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 11 · Messagerie',
        headline: 'Communiquer avec l’équipe',
        body: 'Centralisez vos échanges et vos fichiers professionnels.',
        voiceOver:
          'La messagerie intégrée vous permet d’échanger rapidement avec toute l’entreprise ou en privé avec un collègue.',
        accentHex: '#128C7E',
      },
      {
        id: 'e11-chat',
        label: 'Canaux',
        durationSec: 7,
        visualType: 'messenger_flow',
        kicker: 'Général & direct',
        headline: 'Annonces collectives ou discussions ciblées',
        body: 'Choisissez le canal Général ou cliquez sur un collaborateur pour démarrer une conversation directe.',
        voiceOver:
          'Utilisez le canal Général pour une information destinée à tous, ou ouvrez un message direct avec un collègue précis.',
        accentHex: '#16A36A',
      },
      {
        id: 'e11-files',
        label: 'Fichiers & recherche',
        durationSec: 7,
        visualType: 'attachment_share',
        kicker: 'Partage simple',
        headline: 'Envoyez vos fichiers et retrouvez tout message',
        body: 'Joignez documents ou captures d’écran et utilisez la recherche interne pour retrouver un ancien échange.',
        voiceOver:
          'Ajoutez des pièces jointes en un clic. Chaque nouveau message déclenche une alerte verte qui ouvre directement la bonne conversation.',
        accentHex: '#0D9488',
      },
      {
        id: 'e11-outro',
        label: 'À retenir',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Échanges tracés',
        headline: 'Tout reste retrouvable au même endroit',
        body: 'Téléchargez les pièces jointes reçues directement depuis le fil de discussion.',
        voiceOver:
          'Vos documents et décisions restent centralisés et faciles à retrouver à tout moment.',
        accentHex: '#128C7E',
        bullets: [
          'Canal Général & messages directs',
          'Envoi et téléchargement de fichiers',
          'Recherche rapide dans les échanges',
        ],
      },
    ],
  },
  {
    id: 'rapports-profil-et-pwa',
    number: '12',
    scope: 'employee',
    title: 'Mes rapports, profil, préférences et installation PWA',
    shortTitle: 'Rapports, profil & PWA',
    summary:
      'Suivre sa performance personnelle, exporter PDF/CSV, régler son profil et installer l’application.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#172D4D',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'e12-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 12 · Bilan & installation',
        headline: 'Vos rapports, votre profil et l’app bureau',
        body: 'Suivez vos résultats et installez WELLBORNE FLOW en un clic.',
        voiceOver:
          'Pour conclure le parcours collaborateur, découvrez vos rapports personnels, votre profil et l’installation sur bureau ou mobile.',
        accentHex: '#172D4D',
      },
      {
        id: 'e12-reports',
        label: 'Mes rapports',
        durationSec: 7.5,
        visualType: 'reports_export_panel',
        kicker: 'Suivi personnel',
        headline: 'Analysez votre taux de réalisation et exportez',
        body: 'Choisissez votre période (jour, semaine, mois ou personnalisée) et téléchargez vos rapports PDF ou CSV.',
        voiceOver:
          'Dans Mes rapports, consultez vos tâches réalisées, en retard et missions acceptées, puis exportez votre bilan en PDF ou CSV.',
        accentHex: '#3578C8',
      },
      {
        id: 'e12-pwa',
        label: 'Installation PWA',
        durationSec: 7.5,
        visualType: 'pwa_install_flow',
        kicker: 'Bureau & mobile',
        headline: 'Installez la plateforme comme un vrai logiciel',
        body: 'Cliquez sur « Installer » dans la barre supérieure pour ajouter l’icône WELLBORNE FLOW sur votre bureau.',
        voiceOver:
          'Cliquez sur le bouton Installer en haut de l’écran. Sur téléphone Safari, utilisez Partager puis Sur l’écran d’accueil.',
        accentHex: '#16A36A',
      },
      {
        id: 'e12-outro',
        label: 'Profil & préférences',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Votre compte',
        headline: 'Gardez vos informations et alertes à jour',
        body: 'Mettez à jour votre photo, poste, département et préférences de notification dans Mon profil et Préférences.',
        voiceOver:
          'Pensez à vérifier votre profil et vos préférences de notification pour une expérience adaptée à votre rythme.',
        accentHex: '#172D4D',
        bullets: [
          'Exports PDF et CSV individuels',
          'Photo et préférences de notifications',
          'Icône bureau / mobile avec cache local',
        ],
      },
    ],
  },
  {
    id: 'mot-de-passe-oublie-et-securite',
    number: '13',
    scope: 'employee',
    title: 'Mot de passe oublié, vérification e-mail et accès sécurisé',
    shortTitle: 'Récupération & sécurité compte',
    summary:
      'Réinitialiser son mot de passe, renvoyer l’e-mail de vérification, suivre le statut d’activation et se déconnecter.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#172D4D',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.6,
    scenes: [
      {
        id: 'e13-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 13 · Sécurité du compte',
        headline: 'Récupérer et sécuriser son accès',
        body: 'Mot de passe oublié, validation e-mail et déconnexion propre.',
        voiceOver:
          'Découvrez comment récupérer l’accès à votre compte et comprendre les statuts de vérification et d’activation.',
        accentHex: '#172D4D',
      },
      {
        id: 'e13-flow',
        label: 'Étapes d’accès',
        durationSec: 7.5,
        visualType: 'sidebar_overview',
        kicker: 'Connexion protégée',
        headline: 'Réinitialisez votre mot de passe en 2 minutes',
        body: 'Depuis « Mot de passe oublié », saisissez votre e-mail pour recevoir un lien sécurisé. Vérifiez ensuite votre boîte mail avant la connexion.',
        voiceOver:
          'Si vous oubliez votre mot de passe, cliquez sur Mot de passe oublié sur l’écran de connexion. Vous recevrez immédiatement un lien de réinitialisation. Un e-mail non vérifié bloque automatiquement l’accès par sécurité.',
        accentHex: '#3578C8',
      },
      {
        id: 'e13-outro',
        label: 'Statuts & déconnexion',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Protection des données',
        headline: 'Trois états clairs pour chaque compte',
        body: 'En attente d’activation, Actif ou Suspendu. Utilisez l’icône Déconnexion en bas du menu sur tout poste partagé.',
        voiceOver:
          'Sur un ordinateur partagé, pensez toujours à cliquer sur Se déconnecter en bas du menu latéral.',
        accentHex: '#16A36A',
        bullets: [
          'Lien de réinitialisation par e-mail',
          'Vérification d’adresse obligatoire',
          'Déconnexion rapide depuis le menu',
        ],
      },
    ],
  },
  {
    id: 'clients-codes-et-etiquettes',
    number: '14',
    scope: 'employee',
    title: 'Clients, codes structurés WB et étiquettes personnalisées',
    shortTitle: 'Clients & étiquettes',
    summary:
      'Sélectionner ou créer un client, générer un code structuré et organiser ses tâches avec des étiquettes colorées.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#2563EB',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'e14-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 14 · Classement',
        headline: 'Clients, codes WB et étiquettes',
        body: 'Structurez chaque dossier pour le retrouver instantanément.',
        voiceOver:
          'Voyons comment relier vos tâches à un client, utiliser la codification automatique WB et gérer vos étiquettes colorées.',
        accentHex: '#2563EB',
      },
      {
        id: 'e14-clients',
        label: 'Clients & codes',
        durationSec: 7.5,
        visualType: 'task_creation_flow',
        kicker: 'Codification automatique',
        headline: 'Sélectionnez ou ajoutez un client à la volée',
        body: 'Le code structuré associe le sigle client, la date et un numéro unique afin d’éviter toute confusion entre dossiers.',
        voiceOver:
          'Dans le formulaire de tâche, choisissez un client existant ou créez-le directement. Le code structuré WB est généré automatiquement et devient recherchable partout.',
        accentHex: '#2563EB',
      },
      {
        id: 'e14-labels',
        label: 'Gestionnaire d’étiquettes',
        durationSec: 7,
        visualType: 'task_progress_board',
        kicker: 'Bouton Étiquettes',
        headline: 'Créez des repères par priorité, service ou projet',
        body: 'Depuis Mes tâches ou la fiche tâche, ajoutez, modifiez ou supprimez des étiquettes colorées pour filtrer en un clic.',
        voiceOver:
          'Ouvrez le gestionnaire Étiquettes pour créer vos propres repères visuels par département, priorité ou type de projet, puis combinez-les dans vos filtres.',
        accentHex: '#0D9488',
      },
      {
        id: 'e14-outro',
        label: 'À retenir',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Organisation homogène',
        headline: 'Des dossiers propres pour toute l’équipe',
        body: 'Clients et étiquettes restent partagés à l’échelle de l’entreprise pour des recherches ultra-rapides.',
        voiceOver:
          'Une bonne codification client et quelques étiquettes bien choisies suffisent pour garder des tableaux parfaitement lisibles.',
        accentHex: '#16A36A',
        bullets: [
          'Création rapide de client intégrée',
          'Code structuré WB généré seul',
          'Étiquettes colorées filtrables',
        ],
      },
    ],
  },
  {
    id: 'pieces-jointes-et-detail-tache',
    number: '15',
    scope: 'employee',
    title: 'Fiche tâche : pièces jointes (1 Go), édition et archivage',
    shortTitle: 'Pièces jointes & fiche tâche',
    summary:
      'Ajouter jusqu’à 10 fichiers (1 Go max/fichier), éditer dates/priorité/client, publier un brouillon et archiver proprement.',
    category: 'taches',
    audience: 'Collaborateurs',
    accentHex: '#0D9488',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.68,
    scenes: [
      {
        id: 'e15-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 15 · Fiche tâche',
        headline: 'Maîtriser la fiche détaillée et les fichiers',
        body: 'Jusqu’à 1 Go par pièce jointe, édition rapide et archivage sûr.',
        voiceOver:
          'La fiche détaillée centralise tout ce qui concerne une tâche : fichiers volumineux, progression, dates et historique.',
        accentHex: '#0D9488',
      },
      {
        id: 'e15-files',
        label: 'Pièces jointes 1 Go',
        durationSec: 8,
        visualType: 'attachment_share',
        kicker: 'Transfert sécurisé par morceaux',
        headline: 'Joignez jusqu’à 10 fichiers (jusqu’à 1 Go chacun)',
        body: 'Suivez la barre de progression pendant l’envoi. Tous vos livrables, PDF, vidéos et archives sont téléchargeables en un clic.',
        voiceOver:
          'Ajoutez jusqu’à dix fichiers par tâche, jusqu’à un gigaoctet par fichier. Le transfert s’effectue par morceaux sécurisés avec indicateur de progression.',
        accentHex: '#0D9488',
      },
      {
        id: 'e15-meta',
        label: 'Édition & brouillons',
        durationSec: 7,
        visualType: 'task_progress_board',
        kicker: 'Mise à jour continue',
        headline: 'Modifiez dates, priorité, client et progression',
        body: 'Passez de Brouillon privé à Publiée quand le dossier est prêt. Ajustez la progression manuelle ou cochez vos sous-tâches.',
        voiceOver:
          'Vous pouvez modifier la date planifiée, l’échéance, la priorité ou le client lié à tout moment, puis publier un brouillon dans l’espace commun d’un simple clic.',
        accentHex: '#3578C8',
      },
      {
        id: 'e15-outro',
        label: 'Suppression logique',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Historique préservé',
        headline: 'Archivage sans perte de traçabilité',
        body: 'L’icône Corbeille effectue une suppression logique afin de conserver l’historique d’activité de l’entreprise.',
        voiceOver:
          'Besoin de retirer une tâche obsolète ? L’archivage logique la retire des listes actives tout en préservant l’historique.',
        accentHex: '#16A36A',
        bullets: [
          '10 fichiers max · 1 Go par fichier',
          'Publication brouillon → Espace commun',
          'Archivage logique avec historique',
        ],
      },
    ],
  },
  {
    id: 'widgets-tableau-de-bord',
    number: '16',
    scope: 'employee',
    title: 'Personnaliser son tableau de bord : widgets et raccourcis',
    shortTitle: 'Widgets & raccourcis',
    summary:
      'Réorganiser les blocs, appliquer un preset, ajuster les largeurs, ajouter des raccourcis et agir vite sur ses tâches.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'e16-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 16 · Productivité',
        headline: 'Un tableau de bord à votre image',
        body: 'Choisissez, ordonnez et redimensionnez chaque bloc d’information.',
        voiceOver:
          'Adaptez votre accueil à votre méthode de travail grâce aux widgets personnalisables et aux raccourcis rapides.',
        accentHex: '#3578C8',
      },
      {
        id: 'e16-layout',
        label: 'Mode Réorganiser',
        durationSec: 7.5,
        visualType: 'sidebar_overview',
        kicker: 'Bouton Réorganiser & Widgets',
        headline: 'Déplacez, masquez ou élargissez chaque bloc',
        body: 'Activez « Réorganiser » pour monter, descendre ou redimensionner vos widgets, ou appliquez une disposition pré-réglée en un clic.',
        voiceOver:
          'Cliquez sur Réorganiser pour ajuster l’ordre et la largeur de vos blocs, puis ouvrez le catalogue Widgets pour afficher uniquement ce qui vous est utile.',
        accentHex: '#3578C8',
      },
      {
        id: 'e16-outro',
        label: 'Actions rapides',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Enregistrement automatique',
        headline: 'Démarrez ou validez (1/2) depuis l’accueil',
        body: 'Vos raccourcis personnalisés, graphiques de tendance et bandeaux 15h30 / 20h00 s’affichent en temps réel.',
        voiceOver:
          'Vos préférences sont sauvegardées automatiquement. Vous pouvez aussi démarrer ou soumettre une tâche en première validation directement depuis l’accueil.',
        accentHex: '#16A36A',
        bullets: [
          'Presets et largeurs modulables',
          'Raccourcis personnalisés ajoutables',
          'Démarrage et validation 1/2 rapides',
        ],
      },
    ],
  },
  {
    id: 'mode-hors-ligne-et-synchronisation',
    number: '17',
    scope: 'employee',
    title: 'Mode hors ligne, cache local et synchronisation',
    shortTitle: 'Mode hors ligne & synchro',
    summary:
      'Continuer à consulter ses données en cas de coupure réseau et resynchroniser automatiquement au retour d’Internet.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#D97706',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'e17-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 17 · Continuité',
        headline: 'Travailler même sur connexion instable',
        body: 'Cache local persistant et indicateur réseau transparent.',
        voiceOver:
          'Wellborne Flow intègre un cache local sécurisé pour rester utilisable même lorsque votre connexion internet est temporairement interrompue.',
        accentHex: '#D97706',
      },
      {
        id: 'e17-offline',
        label: 'Bandeau réseau',
        durationSec: 7.5,
        visualType: 'pwa_install_flow',
        kicker: 'Indicateur automatique',
        headline: 'Un bandeau clair vous avertit en temps réel',
        body: 'Dès que la connexion faiblit, vos données déjà chargées restent consultables. Le bouton « Réessayer » relance la synchro manuellement.',
        voiceOver:
          'En cas de coupure, un bandeau vous signale le mode hors ligne actif. Dès le retour du réseau, la plateforme se resynchronise automatiquement sans action complexe.',
        accentHex: '#D97706',
      },
      {
        id: 'e17-outro',
        label: 'Bonnes pratiques',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Fiabilité multi-onglets',
        headline: 'Aucune action perdue en cas de micro-coupure',
        body: 'Attendez le retour de la connexion avant d’envoyer de très gros fichiers (pièces jointes volumineuses).',
        voiceOver:
          'Pensez simplement à disposer d’une connexion active lors du téléversement de fichiers volumineux.',
        accentHex: '#16A36A',
        bullets: [
          'Cache local IndexedDB multi-onglets',
          'Reprise automatique au retour réseau',
          'Bouton Réessayer en cas de besoin',
        ],
      },
    ],
  },
  {
    id: 'planification-soir-20h-demain',
    number: '18',
    scope: 'employee',
    title: 'Planifier sa journée de demain avec le rappel de 20h00',
    shortTitle: 'Planification du soir (20h)',
    summary:
      'Utiliser l’alerte indigo de 20h00 pour noter ses tâches du lendemain et démarrer la matinée sans hésitation.',
    category: 'routine',
    audience: 'Collaborateurs',
    accentHex: '#4F46E5',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'e18-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 18 · Routine du soir',
        headline: 'Préparer demain dès 20h00',
        body: 'Un rappel automatique pour une matinée structurée et sereine.',
        voiceOver:
          'Chaque soir à 20 heures sur le fuseau Africa Douala, Wellborne Flow vous aide à planifier votre journée du lendemain.',
        accentHex: '#4F46E5',
      },
      {
        id: 'e18-flow',
        label: 'Formulaire pré-daté',
        durationSec: 7.5,
        visualType: 'calendar_grid_view',
        kicker: 'Alerte indigo · Demain',
        headline: 'Ouvrez la création pré-remplie à la date de demain',
        body: 'Si aucune tâche n’est encore planifiée pour le lendemain, le bandeau et la notification ouvrent le formulaire déjà daté.',
        voiceOver:
          'Cliquez sur Noter mes tâches de demain depuis le bandeau du tableau de bord ou la notification indigo. La date de planification est déjà positionnée au lendemain.',
        accentHex: '#4F46E5',
      },
      {
        id: 'e18-outro',
        label: 'Bénéfice immédiat',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Zéro oubli matinal',
        headline: 'Tout apparaît instantanément dans votre Planning',
        body: 'Dès votre connexion le lendemain matin, vos priorités remontent dans Mes tâches du jour.',
        voiceOver:
          'Le lendemain matin, toutes les tâches notées la veille sont prêtes dans votre tableau de bord et votre planning.',
        accentHex: '#16A36A',
        bullets: [
          'Rappel automatique à 20h00',
          'Date du lendemain pré-remplie',
          'Synchronisation Planning & Accueil',
        ],
      },
    ],
  },
  {
    id: 'guide-videotheque-tutoriels',
    number: '19',
    scope: 'employee',
    title: 'Utiliser les vidéos tutorielles, voix off et export .webm',
    shortTitle: 'Utiliser les tutoriels vidéo',
    summary:
      'Naviguer par chapitres, activer sous-titres et voix off, basculer 16:9 / 9:16 et télécharger les capsules ou scripts.',
    category: 'demarrage',
    audience: 'Collaborateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'e19-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Épisode 19 · Auto-formation',
        headline: 'Tirer parti de la vidéothèque intégrée',
        body: 'Tous vos guides animés accessibles directement dans l’application.',
        voiceOver:
          'Voici comment naviguer dans cette vidéothèque, activer la lecture vocale et exporter n’importe quelle capsule.',
        accentHex: '#3578C8',
      },
      {
        id: 'e19-controls',
        label: 'Lecteur & formats',
        durationSec: 7.5,
        visualType: 'reports_export_panel',
        kicker: '16:9 Paysage & 9:16 Mobile',
        headline: 'Sous-titres, son, voix off, thème et plein écran',
        body: 'Utilisez Espace pour lire/pauser, les flèches pour avancer ou reculer de 3 secondes, et cliquez sur un chapitre pour y sauter.',
        voiceOver:
          'Choisissez le format paysage ou mobile vertical, activez les sous-titres, les effets sonores ou la voix off navigateur, et naviguez librement entre les chapitres.',
        accentHex: '#3578C8',
      },
      {
        id: 'e19-outro',
        label: 'Partage équipe',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Export hors ligne',
        headline: 'Téléchargez la vidéo .webm ou le script .txt',
        body: 'Partagez les tutoriels directement sur WhatsApp ou en réunion d’intégration des nouveaux collaborateurs.',
        voiceOver:
          'En un clic, exportez la capsule en vidéo webm ou copiez son script voix off pour former rapidement un nouveau collègue.',
        accentHex: '#16A36A',
        bullets: [
          'Formats 16:9 et 9:16 disponibles',
          'Voix off et script texte téléchargeable',
          'Export vidéo .webm prêt à partager',
        ],
      },
    ],
  },

  // =========================================================================
  // ADMINISTRATEUR & SUPERVISION — 10 ÉPISODES (VISIBLES UNIQUEMENT AUX ADMINS)
  // =========================================================================
  {
    id: 'admin-vue-generale',
    number: 'A1',
    scope: 'admin',
    title: 'Tableau de bord administrateur et supervision',
    shortTitle: 'Pilotage administrateur',
    summary:
      'Suivre l’activité globale de l’entreprise, les tâches prioritaires, les retards et les bilans de 15h30.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#172D4D',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'a1-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A1 · Supervision',
        headline: 'Piloter l’entreprise depuis l’espace Admin',
        body: 'Une vision centralisée de toutes les équipes et priorités.',
        voiceOver:
          'Ce module est réservé aux administrateurs. Découvrez comment piloter l’activité globale depuis les tableaux de bord Administration et Vue générale.',
        accentHex: '#172D4D',
      },
      {
        id: 'a1-overview',
        label: 'Vue globale',
        durationSec: 7.5,
        visualType: 'sidebar_overview',
        kicker: 'Sections Administration & Supervision',
        headline: 'Indicateurs consolidés et alertes en temps réel',
        body: 'Repérez immédiatement les comptes en attente, les tâches en retard, les soumissions 1/2 et les bilans 15h30 reçus.',
        voiceOver:
          'Depuis la barre latérale, basculez entre Administration pour la gouvernance et Supervision pour suivre les tâches, missions et validations.',
        accentHex: '#3578C8',
      },
      {
        id: 'a1-outro',
        label: 'Routines de pilotage',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Réflexes quotidiens',
        headline: 'Trois points de contrôle clés par jour',
        body: 'Comptes à activer, travaux en attente de validation finale et tâches non soldées.',
        voiceOver:
          'En un coup d’œil chaque matin et soir, vérifiez les comptes à activer, les validations en attente et le suivi des règlements.',
        accentHex: '#16A36A',
        bullets: [
          'Activer les nouveaux collaborateurs',
          'Traiter les validations 1/2 en attente',
          'Suivre les retards et bilans 15h30',
        ],
      },
    ],
  },
  {
    id: 'admin-utilisateurs-roles',
    number: 'A2',
    scope: 'admin',
    title: 'Gérer les utilisateurs, rôles et activations',
    shortTitle: 'Utilisateurs & rôles',
    summary:
      'Activer les comptes en attente, définir les rôles (Employé, Responsable, Admin) et suspendre un accès.',
    category: 'admin_users',
    audience: 'Administrateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a2-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A2 · Accès',
        headline: 'Gérer les utilisateurs et les rôles',
        body: 'Maîtrisez qui accède à la plateforme et avec quels droits.',
        voiceOver:
          'Dans Utilisateurs et Rôles, activez les nouvelles inscriptions et attribuez exactement les bonnes permissions.',
        accentHex: '#3578C8',
      },
      {
        id: 'a2-panel',
        label: 'Gestion des comptes',
        durationSec: 8,
        visualType: 'admin_users_panel',
        kicker: 'Administration / Utilisateurs',
        headline: 'Activez, changez le rôle ou suspendez en un clic',
        body: 'Chaque nouveau compte attend votre validation. Attribuez le rôle Employé, Responsable ou Administrateur selon la fonction.',
        voiceOver:
          'Repérez les comptes En attente d’activation et validez leur accès. Modifiez les rôles entre Employé, Responsable et Administrateur, ou suspendez immédiatement un compte en cas de départ.',
        accentHex: '#3578C8',
      },
      {
        id: 'a2-outro',
        label: 'Sécurité',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Principe de moindre privilège',
        headline: 'Chaque modification est journalisée',
        body: 'Consultez également l’annuaire des employés pour voir les départements et charges actives.',
        voiceOver:
          'Chaque changement de rôle ou de statut est automatiquement enregistré dans les journaux de sécurité.',
        accentHex: '#16A36A',
        bullets: [
          'Activation des comptes vérifiés',
          '3 niveaux : Employé, Responsable, Admin',
          'Suspension réversible à tout moment',
        ],
      },
    ],
  },
  {
    id: 'admin-attribuer-taches-missions',
    number: 'A3',
    scope: 'admin',
    title: 'Créer des missions et attribuer des tâches directes',
    shortTitle: 'Attribution & missions',
    summary:
      'Attribuer une tâche individuelle ou lancer une mission multi-collaborateurs avec checklist et pièces jointes.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#2563EB',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'a3-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A3 · Délégation',
        headline: 'Attribuer une tâche ou créer une mission',
        body: 'Confiez un travail individuel ou collectif avec suivi indépendant.',
        voiceOver:
          'Voyons comment déléguer efficacement via une tâche directe ou une mission multi-collaborateurs.',
        accentHex: '#2563EB',
      },
      {
        id: 'a3-create',
        label: 'Création & assignation',
        durationSec: 8,
        visualType: 'task_creation_flow',
        kicker: 'Formulaire d’attribution',
        headline: 'Client, code structuré, checklist et destinataires',
        body: 'Sélectionnez un ou plusieurs collaborateurs : chacun reçoit sa notification bleue et son propre suivi d’acceptation.',
        voiceOver:
          'Dans Créer une mission, ajoutez les objectifs, instructions, pièces jointes et la checklist modèle. Chaque collaborateur sélectionné reçoit son affectation individuelle et une notification bleue.',
        accentHex: '#2563EB',
      },
      {
        id: 'a3-colors',
        label: 'Suivi couleur',
        durationSec: 7.5,
        visualType: 'mission_color_states',
        kicker: 'Retour instantané',
        headline: 'Lisez immédiatement les acceptations et refus',
        body: 'Bleu en attente, vert accepté, rouge refusé avec motif, sarcelle travail soumis pour validation.',
        voiceOver:
          'Suivez les réponses en couleur : vert dès qu’un collaborateur accepte, rouge avec son motif s’il refuse, et sarcelle lorsqu’il soumet son travail.',
        accentHex: '#16A36A',
      },
      {
        id: 'a3-outro',
        label: 'Bon réflexe',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Suivi individuel',
        headline: 'Le refus d’un collaborateur ne bloque pas l’équipe',
        body: 'Chaque affectation reste isolée dans sa progression et ses livrables.',
        voiceOver:
          'Sur une mission collective, l’avancement de chaque collaborateur est suivi de façon totalement indépendante.',
        accentHex: '#16A36A',
        bullets: [
          'Tâche directe ou mission collective',
          'Code structuré et dossier client liés',
          'Acceptations et refus tracés',
        ],
      },
    ],
  },
  {
    id: 'admin-supervision-equipe',
    number: 'A4',
    scope: 'admin',
    title: 'Toutes les tâches, missions et planning équipe',
    shortTitle: 'Supervision & planning équipe',
    summary:
      'Surveiller les tâches publiées de tous les services et équilibrer les échéances sur le calendrier collectif.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#0284C7',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a4-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A4 · Équipe',
        headline: 'Superviser les charges et les délais',
        body: 'Toutes les tâches, missions et échéances de l’entreprise réunies.',
        voiceOver:
          'Gardez une longueur d’avance sur les délais grâce aux vues Toutes les tâches, Toutes les missions et Planning équipe.',
        accentHex: '#0284C7',
      },
      {
        id: 'a4-cal',
        label: 'Planning équipe',
        durationSec: 8,
        visualType: 'calendar_grid_view',
        kicker: 'Calendrier collectif',
        headline: 'Visualisez qui travaille sur quoi jour par jour',
        body: 'Filtrez par collaborateur, priorité ou client pour détecter les surcharges et les retards.',
        voiceOver:
          'Dans Planning équipe, visualisez les tâches de tous les collaborateurs en vue semaine ou mois afin de répartir les charges de manière équilibrée.',
        accentHex: '#0284C7',
      },
      {
        id: 'a4-outro',
        label: 'Synthèse',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Pilotage opérationnel',
        headline: 'Anticipez avant qu’un retard n’apparaisse',
        body: 'Accédez à chaque dossier en un clic depuis les listes globales.',
        voiceOver:
          'Utilisez les filtres combinés pour isoler les dossiers critiques ou les missions proches de l’échéance.',
        accentHex: '#16A36A',
        bullets: [
          'Vue globale de toutes les tâches publiées',
          'Suivi individuel sur chaque mission',
          'Calendrier équipe semaine / mois',
        ],
      },
    ],
  },
  {
    id: 'admin-double-validation-reglements',
    number: 'A5',
    scope: 'admin',
    title: 'Validation finale (2/2) et suivi des règlements',
    shortTitle: 'Validations & règlements',
    summary:
      'Approuver définitivement les travaux soumis (1/2), demander des corrections et gérer Soldé / Non soldé.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#0D9488',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.72,
    scenes: [
      {
        id: 'a5-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A5 · Clôture',
        headline: '2ème validation finale et règlements',
        body: 'Validez définitivement les livrables et suivez les paiements.',
        voiceOver:
          'Seul un administrateur peut effectuer la deuxième validation finale avant archivage et attribuer le statut financier.',
        accentHex: '#0D9488',
      },
      {
        id: 'a5-val',
        label: 'Double validation',
        durationSec: 8.5,
        visualType: 'validation_2step_flow',
        kicker: 'Menu Validations',
        headline: 'Approuver (2/2) ou demander des corrections',
        body: 'Pour archiver, choisissez obligatoirement « Déjà payé / soldé » ou « Non soldé ». Les non soldées restent suivies à 21h00.',
        voiceOver:
          'Examinez chaque travail soumis en étape un sur deux. Demandez des corrections si nécessaire, ou validez définitivement en indiquant Déjà payé soldé ou Non soldé. Les tâches non soldées peuvent être régularisées plus tard en un clic.',
        accentHex: '#16A36A',
      },
      {
        id: 'a5-outro',
        label: 'Rigueur financière',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Contrôle complet',
        headline: 'Aucune tâche clôturée sans traçabilité',
        body: 'Utilisez l’onglet Non soldées dans Validations pour suivre les dossiers à régler.',
        voiceOver:
          'L’onglet dédié aux tâches non soldées vous permet de retrouver immédiatement tous les dossiers en attente de règlement.',
        accentHex: '#0D9488',
        bullets: [
          'Demande de corrections motivée',
          'Choix obligatoire : Soldé / Non soldé',
          'Archivage et horodatage automatiques',
        ],
      },
    ],
  },
  {
    id: 'admin-rapports-collectifs',
    number: 'A6',
    scope: 'admin',
    title: 'Rapports collectifs et exports PDF / CSV',
    shortTitle: 'Rapports collectifs',
    summary:
      'Comparer la performance de l’équipe et télécharger les 3 formats PDF ainsi que les tableaux CSV.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a6-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A6 · Reporting',
        headline: 'Rapports collectifs et exports officiels',
        body: 'Des bilans précis prêts pour vos réunions de direction.',
        voiceOver:
          'Générez des rapports individuels ou collectifs sur n’importe quelle période en quelques secondes.',
        accentHex: '#3578C8',
      },
      {
        id: 'a6-export',
        label: 'PDF & CSV',
        durationSec: 8,
        visualType: 'reports_export_panel',
        kicker: 'Menu Rapports',
        headline: '3 formats PDF et exports CSV compatibles Excel',
        body: 'Exportez le bilan complet, la synthèse exécutive ou le détail des tâches, filtré par période et par collaborateur.',
        voiceOver:
          'Choisissez une période quotidienne, hebdomadaire, mensuelle ou personnalisée. Téléchargez la synthèse exécutive PDF, le rapport complet ou les tableaux CSV pour Excel.',
        accentHex: '#3578C8',
      },
      {
        id: 'a6-outro',
        label: 'Indicateurs fiables',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Aide à la décision',
        headline: 'Taux de réalisation vs progression active',
        body: 'Les données incluent aussi le décompte Soldé / Non soldé et les missions acceptées ou refusées.',
        voiceOver:
          'Chaque export reflète fidèlement l’état réel de l’équipe et l’avancement des tâches actives.',
        accentHex: '#16A36A',
        bullets: [
          'Rapports individuels et collectifs',
          '3 formats PDF prêts à partager',
          'CSV sécurisés pour Excel / Sheets',
        ],
      },
    ],
  },
  {
    id: 'admin-parametres-et-securite',
    number: 'A7',
    scope: 'admin',
    title: 'Paramètres généraux, rappels et journaux de sécurité',
    shortTitle: 'Paramètres & sécurité',
    summary:
      'Régler le fuseau et les horaires 15h30 / 20h00 / 21h00, tester les envois et auditer l’historique.',
    category: 'admin_systeme',
    audience: 'Administrateurs',
    accentHex: '#4F46E5',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a7-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A7 · Gouvernance',
        headline: 'Paramètres généraux et sécurité',
        body: 'Configurez vos cycles quotidiens et vérifiez la traçabilité.',
        voiceOver:
          'Dans Paramètres généraux et Journaux de sécurité, vous pilotez la configuration de l’entreprise et contrôlez chaque action sensible.',
        accentHex: '#4F46E5',
      },
      {
        id: 'a7-reminders',
        label: 'Horaires & tests',
        durationSec: 8,
        visualType: 'daily_rhythm_timeline',
        kicker: 'Cycles automatisés',
        headline: 'Paramétrez et testez 15h30, 20h00 et 21h00',
        body: 'Modifiez le nom de l’entreprise, le fuseau horaire et déclenchez un test sans doublon pour chaque notification.',
        voiceOver:
          'Ajustez les horaires du bilan de 15 heures 30, de la planification de 20 heures et du contrôle de 21 heures. Des boutons de test dédiés vérifient les envois sans créer de doublons.',
        accentHex: '#4F46E5',
      },
      {
        id: 'a7-outro',
        label: 'Journaux d’audit',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Contrôle & audit',
        headline: 'Historique horodaté de toutes les opérations',
        body: 'Consultez les créations, changements de rôle, acceptations, refus, validations et exports.',
        voiceOver:
          'Ouvrez Journaux de sécurité et Historique pour auditer chaque opération horodatée avec l’auteur et l’élément concerné.',
        accentHex: '#172D4D',
        bullets: [
          'Horaires de rappels personnalisables',
          'Tests idempotents sans doublon',
          'Journal d’audit complet et horodaté',
        ],
      },
    ],
  },
  {
    id: 'admin-annuaire-et-charges',
    number: 'A8',
    scope: 'admin',
    title: 'Annuaire des collaborateurs et suivi des charges',
    shortTitle: 'Annuaire & charges équipe',
    summary:
      'Consulter chaque collaborateur, son département, son rôle et la répartition des tâches et missions actives.',
    category: 'admin_users',
    audience: 'Administrateurs',
    accentHex: '#3578C8',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a8-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A8 · Ressources',
        headline: 'Annuaire et charge de travail équipe',
        body: 'Une lecture claire de l’occupation de chaque collaborateur.',
        voiceOver:
          'Depuis la rubrique Employés, suivez facilement les départements et la charge réelle de chaque membre de l’équipe.',
        accentHex: '#3578C8',
      },
      {
        id: 'a8-dir',
        label: 'Charges actives',
        durationSec: 7.5,
        visualType: 'admin_users_panel',
        kicker: 'Menu Supervision / Employés',
        headline: 'Repérez les disponibilités et surcharges',
        body: 'Visualisez en direct le nombre de tâches en cours, en retard et de missions acceptées pour mieux répartir les nouvelles demandes.',
        voiceOver:
          'Comparez d’un coup d’œil les tâches actives, les retards et les missions attribuées à chaque collaborateur avant de déléguer une nouvelle priorité.',
        accentHex: '#3578C8',
      },
      {
        id: 'a8-outro',
        label: 'Équilibrage',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Affectation équitable',
        headline: 'Attribuez au bon profil au bon moment',
        body: 'Les données sont isolées sans exposer d’informations sensibles aux profils non administrateurs.',
        voiceOver:
          'L’annuaire vous aide à équilibrer la charge tout en protégeant la confidentialité des données personnelles.',
        accentHex: '#16A36A',
        bullets: [
          'Vue par département et poste',
          'Compteur de tâches et retards par membre',
          'Respect strict de la confidentialité PII',
        ],
      },
    ],
  },
  {
    id: 'admin-suivi-bilans-15h30',
    number: 'A9',
    scope: 'admin',
    title: 'Superviser les bilans journaliers 15h30 de l’équipe',
    shortTitle: 'Bilans 15h30 de l’équipe',
    summary:
      'Consulter les comptes-rendus quotidiens déposés par chaque service, détecter les blocages et suivre les heures.',
    category: 'admin_supervision',
    audience: 'Administrateurs',
    accentHex: '#0284C7',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.62,
    scenes: [
      {
        id: 'a9-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A9 · Suivi quotidien',
        headline: 'Consulter tous les bilans de 15h30',
        body: 'Repérez vite les avancées concrètes et les blocages du jour.',
        voiceOver:
          'Chaque après-midi à partir de 15 heures 30, les bilans journaliers des collaborateurs remontent dans votre espace de supervision.',
        accentHex: '#0284C7',
      },
      {
        id: 'a9-review',
        label: 'Lecture consolidée',
        durationSec: 8,
        visualType: 'daily_rhythm_timeline',
        kicker: 'Vue centralisée Admin',
        headline: 'Réalisations, clients, heures passées et blocages',
        body: 'Identifiez immédiatement quel collaborateur a besoin d’appui sur un blocage et vérifiez le plan prévu pour le lendemain.',
        voiceOver:
          'Parcourez les bilans par date et par collaborateur pour lire les réalisations, les clients traités, les heures consacrées et lever rapidement les blocages.',
        accentHex: '#0284C7',
      },
      {
        id: 'a9-outro',
        label: 'Action rapide',
        durationSec: 5,
        visualType: 'outro_checklist',
        kicker: 'Management réactif',
        headline: 'Moins de réunions de point, plus d’efficacité',
        body: 'Relancez en direct dans la messagerie interne si un point exige une clarification.',
        voiceOver:
          'En cas de blocage signalé, ouvrez directement la messagerie ou la tâche concernée pour débloquer la situation.',
        accentHex: '#16A36A',
        bullets: [
          'Centralisation des bilans par jour',
          'Détection immédiate des blocages',
          'Lien direct avec tâches et messagerie',
        ],
      },
    ],
  },
  {
    id: 'admin-gouvernance-clients-etiquettes',
    number: 'A10',
    scope: 'admin',
    title: 'Gouvernance des clients, codes WB/MS et étiquettes globales',
    shortTitle: 'Clients, codes & étiquettes',
    summary:
      'Administrer le répertoire clients, harmoniser les codes missions/tâches et nettoyer les étiquettes ou brouillons.',
    category: 'admin_systeme',
    audience: 'Administrateurs',
    accentHex: '#0D9488',
    thumbnailSceneIndex: 1,
    thumbnailProgress: 0.65,
    scenes: [
      {
        id: 'a10-intro',
        label: 'Ouverture',
        durationSec: 4,
        visualType: 'title_intro',
        kicker: 'Module Admin A10 · Référentiels',
        headline: 'Gouvernance des clients et étiquettes',
        body: 'Des référentiels propres pour des rapports collectifs fiables.',
        voiceOver:
          'Voyons comment maintenir un répertoire clients propre, une codification cohérente et des droits administrateur exclusifs.',
        accentHex: '#0D9488',
      },
      {
        id: 'a10-ref',
        label: 'Référentiels entreprise',
        durationSec: 8,
        visualType: 'task_creation_flow',
        kicker: 'Clients & taxonomie',
        headline: 'Standardisez codes WB / MS et étiquettes de services',
        body: 'Modifiez les fiches clients, maintenez des étiquettes claires par priorité et département, et supprimez les doublons éventuels.',
        voiceOver:
          'En tant qu’administrateur, vous pouvez mettre à jour ou supprimer les clients, étiquettes et rapports obsolètes ainsi que les brouillons non publiés.',
        accentHex: '#0D9488',
      },
      {
        id: 'a10-outro',
        label: 'Qualité des données',
        durationSec: 5.5,
        visualType: 'outro_checklist',
        kicker: 'Droits exclusifs Admin',
        headline: 'Sécurité et cohérence préservées sur tout le compte',
        body: 'Les règles serveur Firestore garantissent que seules les personnes autorisées modifient ou suppriment les référentiels critiques.',
        voiceOver:
          'Grâce aux règles de sécurité Firestore, vos référentiels et journaux d’audit restent protégés contre toute modification non autorisée.',
        accentHex: '#172D4D',
        bullets: [
          'Gestion globale du répertoire clients',
          'Codification structurée WB et MS',
          'Suppressions critiques réservées Admin',
        ],
      },
    ],
  },
];

export function getVisibleEpisodesForRole(isAdmin: boolean): MotionEpisode[] {
  return isAdmin ? MOTION_EPISODES : MOTION_EPISODES.filter((ep) => ep.scope === 'employee');
}

export function getEpisodeDuration(episode: MotionEpisode): number {
  return episode.scenes.reduce((sum, s) => sum + s.durationSec, 0);
}

export function getSceneStartOffset(episode: MotionEpisode, sceneIndex: number): number {
  let offset = 0;
  for (let i = 0; i < sceneIndex && i < episode.scenes.length; i += 1) {
    offset += episode.scenes[i].durationSec;
  }
  return offset;
}

export function resolveSceneAtTime(episode: MotionEpisode, timeSec: number): ResolvedSceneAtTime {
  const totalDurationSec = getEpisodeDuration(episode);
  const clamped = Math.max(0, Math.min(timeSec, Math.max(0, totalDurationSec - 0.001)));
  let acc = 0;

  for (let i = 0; i < episode.scenes.length; i += 1) {
    const scene = episode.scenes[i];
    const end = acc + scene.durationSec;
    if (clamped < end || i === episode.scenes.length - 1) {
      const elapsed = Math.max(0, clamped - acc);
      return {
        scene,
        sceneIndex: i,
        sceneStartSec: acc,
        sceneElapsedSec: elapsed,
        progress: Math.max(0, Math.min(1, elapsed / scene.durationSec)),
        totalDurationSec,
      };
    }
    acc = end;
  }

  return {
    scene: episode.scenes[0],
    sceneIndex: 0,
    sceneStartSec: 0,
    sceneElapsedSec: 0,
    progress: 0,
    totalDurationSec,
  };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildEpisodeScriptText(episode: MotionEpisode): string {
  const total = getEpisodeDuration(episode);
  const lines: string[] = [
    `WELLBORNE FLOW — SCRIPT MOTION DESIGN`,
    `Épisode ${episode.number} : ${episode.title}`,
    `Espace : ${episode.scope === 'admin' ? 'Administration & Supervision' : 'Collaborateur'}`,
    `Public : ${episode.audience}`,
    `Durée totale : ${formatTimecode(total)} (${total.toFixed(1)} s)`,
    `------------------------------------------------------------`,
    ``,
  ];

  let offset = 0;
  for (const [idx, scene] of episode.scenes.entries()) {
    const start = formatTimecode(offset);
    const end = formatTimecode(offset + scene.durationSec);
    lines.push(`[Scène ${idx + 1} · ${start} → ${end} · ${scene.label}]`);
    lines.push(`Titre à l’écran : ${scene.headline}`);
    lines.push(`Sous-titre : ${scene.body}`);
    lines.push(`Voix off : ${scene.voiceOver}`);
    if (scene.bullets && scene.bullets.length > 0) {
      lines.push(`Points affichés : ${scene.bullets.join(' | ')}`);
    }
    lines.push(``);
    offset += scene.durationSec;
  }

  return lines.join('\n');
}
