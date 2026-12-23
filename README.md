# 🥁 MusicBox - Séquenceur de Batterie Professionnel

![Version](https://img.shields.io/badge/version-2.0.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)
![Platform](https://img.shields.io/badge/platform-web-orange.svg)

**MusicBox** est un batteur virtuel inspiré de Guitar Pro, pensé d'abord pour le téléphone : on crée un rythme au doigt, on assemble les blocs en morceau, et on joue par-dessus.

## ✨ Fonctionnalités

- **Grille tactile** : toucher pour poser une note, appui long pour en remplir plusieurs ou en déplacer une. De la ronde à la quadruple-croche, triolets et valeurs pointées. Changer de grille n'efface aucune note.
- **Nuances** : accent, ghost note, flam, roulement, swing réglable par bloc.
- **Batterie virtuelle** : jeu multi-touch, enregistrement en direct calé sur la grille, éléments à glisser sur la grille.
- **Blocs et morceau** : 1 à 8 mesures, de 2/4 à 7/4 et de 5/8 à 12/8, clonage d'un bloc, d'une mesure ou d'une sélection, réorganisation par glisser-déposer, répétitions.
- **Sons** : un kit acoustique enregistré (3 forces de frappe, prises alternées) et 5 kits synthétisés, réglages par élément, import de WAV/MP3. Un son se change partout, ou seulement dans un bloc.
- **Lecture** : boucle, métronome, décompte, tempo au toucher ; écran maintenu allumé.
- **Projets** : enregistrement automatique sur l'appareil ; export WAV, MIDI (une piste, ou une par élément) et `.musicbox` ; partage par lien, le projet entier tient dans l’adresse et ne passe par aucun serveur.
- **Installable** et utilisable hors connexion une fois servie en HTTPS.

## 🚀 Utilisation

Ouvrez `index.html` dans un navigateur, ou la [démo en ligne](https://cheezuts.github.io/MusicBox). Une visite guidée se lance la première fois ; gestes et raccourcis clavier sont dans Menu → Aide.

## 🛠️ Développement

```bash
pnpm install
pnpm dev      # http://localhost:5501, recompile à chaque modification
pnpm tsc      # vérification des types
pnpm lint
pnpm test
pnpm check    # tout à la fois, puis génère app.js
```

`app.js` est généré depuis `src/` et versionné volontairement : l'app s'ouvre ainsi par double-clic et se publie sur GitHub Pages sans étape de build. **Lancez `pnpm check` avant chaque commit** et ne modifiez jamais `app.js` à la main.

```
src/core/    modèle musical, sans DOM : blocs, temps, grooves, MIDI, WAV, lien de partage
src/audio/   synthèse des sons, mixage, lecture programmée sur l'horloge audio
src/state/   état de l'app, annuler/rétablir, stockage IndexedDB
src/ui/      vues et gestes
tests/       tests du cœur et de la synthèse
```

Les positions sont en ticks (480 par noire) et le projet est immuable : chaque modification crée une nouvelle version, ce qui rend l'annulation triviale.

### Kit acoustique

`samples.js` est généré par `node scripts/build-samples.mjs <dossier-de-cache>` (ffmpeg requis) à partir de [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), de Versilian Studios et Karoryfer Samples, en CC0 1.0 (domaine public).

## 🚧 Limites connues

- Kit acoustique : tom médium, tom basse et splash sont dérivés d'autres prises, l'enregistrement n'en contient pas.

- Les **VST** ne peuvent pas être chargés par un navigateur : exportez vos sons en WAV ou MP3 puis importez-les.
- Le tempo est toujours compté à la noire, même en 6/8. Les mesures irrégulières ont un regroupement fixe : 5/8 = 2+3, 7/8 = 2+2+3.
- Un lien de partage ne contient pas les sons importés : envoyez alors le fichier `.musicbox`.

## 🤝 Contribution

Les contributions sont les bienvenues ! Voici comment participer :

### Pour Signaler un Bug
1. Vérifiez les [issues existantes](https://github.com/Cheezuts/MusicBox/issues)
2. Créez une nouvelle issue avec :
   - Description claire du problème
   - Étapes pour reproduire
   - Navigateur et version utilisés

### Pour Proposer une Fonctionnalité
1. Ouvrez une [nouvelle issue](https://github.com/Cheezuts/MusicBox/issues/new)
2. Décrivez la fonctionnalité souhaitée
3. Expliquez le cas d'usage et les bénéfices

### Pour Contribuer au Code
1. **Fork** le projet
2. Créez une **branche de fonctionnalité** (`git checkout -b feature/AmazingFeature`)
3. **Committez** vos changements (`git commit -m 'Add AmazingFeature'`)
4. **Push** vers la branche (`git push origin feature/AmazingFeature`)
5. Ouvrez une **Pull Request**

## 📄 License

Distribué sous licence MIT. Voir `LICENSE` pour plus d'informations.

## 👨‍💻 Auteur

**Cheezuts** - [@Cheezuts](https://github.com/Cheezuts)

## 🙏 Remerciements

- Inspiration tirée de **Guitar Pro** pour l'interface musicale
- **Web Audio API** pour les capacités audio avancées
- Communauté open source pour les bonnes pratiques

## 🔗 Liens Utiles

- [Démo en ligne](https://cheezuts.github.io/MusicBox)
- [Documentation technique](./CLAUDE.md)
- [Signaler un bug](https://github.com/Cheezuts/MusicBox/issues)
- [Demander une fonctionnalité](https://github.com/Cheezuts/MusicBox/issues/new)

---

⭐ **Si ce projet vous plaît, n'hésitez pas à lui donner une étoile !**