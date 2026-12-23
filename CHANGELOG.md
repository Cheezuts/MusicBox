# 📋 Changelog - MusicBox

Toutes les modifications notables de ce projet seront documentées dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
et ce projet adhère au [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Ajouté
- Kit « Acoustique » : vraie batterie enregistrée, trois forces de frappe, prises alternées ; kit par défaut des nouveaux projets
- Métriques en croches : 5/8, 6/8, 7/8, 9/8 et 12/8, avec métronome, décompte, grille et export MIDI adaptés
- Trois grooves en croches : ballade 6/8, blues lent 12/8, rock 7/8
- Export MIDI avec une piste par élément de batterie, en plus de l'export sur une seule piste
- Partage d'un projet par lien (Menu → Exporter), sans serveur ; les sons importés n'y sont pas inclus

### Corrigé
- Reprendre après une pause dans un bloc répété garde la répétition en cours
- Sur ordinateur, cartes de blocs plus compactes : cinq blocs visibles sans défiler en 1440 × 900

## [2.0.0] - 2026-12-22

### Ajouté
- Interface mobile first : trois vues sur téléphone, tout sur un écran sur ordinateur, thèmes clair et sombre
- Gestes tactiles : remplir, déplacer, sélectionner, glisser les éléments et les blocs
- Projets multiples enregistrés automatiquement, import/export `.musicbox`, export WAV
- Enregistrement en direct, métronome, décompte, tempo au toucher
- Mesures à dupliquer, insérer ou extraire ; triolets, valeurs pointées, swing réel
- Application installable et utilisable hors connexion ; visite guidée
- Tests automatisés

### Modifié
- Réécriture en TypeScript ; `script.js` est remplacé par `src/`, compilé dans `app.js`
- Lecture programmée sur l'horloge audio
- Grooves réécrits et complétés (15)

### Corrigé
- Changer de subdivision n'efface plus les notes
- Les boutons Nouveau, Charger, Sauvegarder et Exporter fonctionnent

### Retiré
- Modificateur « lié », remplacé par le roulement

## [1.0.0] - 2024-08-30

### 🎉 Version Initiale

#### ⚠️ Problèmes Connus
- **Boutons Menu Non Fonctionnels** : Nouveau/Charger/Sauvegarder/Exporter/Paramètres nécessitent implémentation
- **Audio Désactivé** : Système audio commenté - sons par défaut manquants dans `/sounds/`
- **Modal Paramètres Vide** : Interface s'ouvre mais contenu non implémenté
- **Tutoriel Manquant** : Guide interactif à créer
- **Export MIDI Partiel** : Fonction incomplète, mapping drum notes à finaliser

#### Ajouté
- **Interface complète** avec système de grille adaptative
- **Drag & Drop** intuitif pour placement des notes
- **Système de patterns** avec pistes multiples
- **Timeline de composition** avec blocs réutilisables
- **Contrôles de transport** (Play, Pause, navigation temporelle)
- **Personnalisation du tempo** et subdivision rythmique
- **Sauvegarde locale** avec LocalStorage
- **Kit de batterie virtuel** avec sons par défaut
- **Export/Import** de projets au format JSON
- **Interface responsive** adaptée aux différents écrans

#### Fonctionnalités Clés
- **Grille adaptative** : 4, 8, 16 subdivisions par mesure
- **Éléments de batterie** : Kick, Snare, Hi-hat, Crash, Ride, Toms
- **Gestion des pistes** : Volume, Mute, Solo par piste
- **Architecture modulaire** : Patterns → Blocs → Compositions
- **Navigation précise** : Curseur de lecture avec synchronisation

#### Technique
- **Web Audio API** pour lecture audio haute performance  
- **JavaScript ES6+** avec architecture orientée objet
- **CSS3** avec animations fluides et responsive design
- **HTML5** sémantique avec support d'accessibilité
- **Configuration TypeScript** pour développement futur
- **ESLint** pour qualité de code

#### Documentation
- **README complet** avec guide d'utilisation
- **CLAUDE.md** avec spécifications techniques détaillées
- **Architecture documentée** pour contributions futures
- **Exemples d'usage** et cas pratiques

### Notes de Développement

#### Choix Techniques
- **Pas de framework** : Vanilla JavaScript pour performance optimale
- **Web Audio API native** : Contrôle précis du timing audio
- **LocalStorage** : Persistance simple sans serveur
- **CSS Grid/Flexbox** : Layout moderne et flexible

#### Performance
- **Timing précis** : Synchronisation audio professionnelle
- **Mémoire optimisée** : Gestion efficace des échantillons audio
- **Compatibilité** : Chrome, Firefox, Safari, Edge modernes

## [0.1.0] - 2024-08-17

### 🚧 Phase de Développement

#### Ajouté
- Structure de base du projet
- Premiers prototypes d'interface
- Configuration des outils de développement
- Architecture initiale des modules

#### En Cours
- Interface utilisateur principale
- Moteur audio de base
- Système de grille rythmique
- Tests de compatibilité navigateur

---

## 🔮 Roadmap Future

### Version 1.1.0 - Amélioration UX
- [ ] Mode sombre/thèmes personnalisables
- [ ] Raccourcis clavier complets
- [ ] Amélioration du feedback visuel
- [ ] Optimisations mobile

### Version 1.2.0 - Export Avancé  
- [ ] Export MIDI complet
- [ ] Export audio WAV/MP3
- [ ] Import de fichiers audio externes
- [ ] Métadonnées et tags

### Version 1.3.0 - Collaboration
- [ ] Partage de projets en ligne
- [ ] Mode multi-utilisateur basique
- [ ] Commentaires sur patterns
- [ ] Historique des versions

### Version 2.0.0 - Plateforme Étendue
- [ ] Support VST/AU plugins
- [ ] API pour développeurs tiers
- [ ] Marketplace de sons et patterns
- [ ] Application desktop (Electron)

---

## 📝 Types de Modifications

- **Ajouté** : Nouvelles fonctionnalités
- **Modifié** : Changements dans les fonctionnalités existantes  
- **Déprécié** : Fonctionnalités bientôt supprimées
- **Supprimé** : Fonctionnalités supprimées
- **Corrigé** : Corrections de bugs
- **Sécurité** : Corrections de vulnérabilités