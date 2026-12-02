# Notes

## Décisions

- Une configuration en quatre couches (outil, profil, équipe, local), toutes de même forme, fusionnées selon la RFC 7386 (les objets fusionnent, les valeurs remplacent, null supprime) et les fichiers remplacés par chemin. Une règle pour tout au lieu d'une par fonctionnalité ; c'est l'ordre que Claude Code utilise lui-même pour ses réglages (utilisateur, projet, local).
- La couche locale vit dans le profil (`projects/<nom>/` avec une liste `match`), pas dans le repo : au travail les repos sont partagés et rien de personnel ne peut y être commité.
- Les valeurs en JSON, la prose en Markdown : une règle de commit ou un modèle d'issue se modifie comme un document, et le Markdown peut porter les bons et mauvais exemples qui font tenir une règle. Le format de stockage ne change rien à la façon dont Claude suit une règle ; seul le hook commit-msg l'impose.
- Les listes qu'on complète sont des objets (`audit.require`, `full_prose_for` de caveman) : une couche ajoute, change ou retire une entrée sans réécrire la liste.
- Le schéma est fermé par défaut et ne s'ouvre qu'à des points d'extension nommés (`catalog`, `git.labels`, `git.commitTypes`, les fichiers) : le cadre évolue par un changement de schéma, pas par accident.
- Les conventions sont données par le hook de session plutôt qu'importées depuis `~/.claude/CLAUDE.md`, pour qu'une couche locale puisse les retirer ou les remplacer par dossier.
- Un plugin pour le code, un profil dans `~/.config/preflight-env/` pour les données de l'utilisateur : le cache des plugins est remplacé à chaque mise à jour, le profil se modifie en direct et peut être un repo git.
- Le questionnaire est un skill (Claude pose les questions via AskUserQuestion), pas un assistant en terminal : aucun code d'interface, et Claude peut expliquer chaque option à un débutant. La CLI fait la partie déterministe (scan, plan, apply).
- Trois types d'outils : `plugin` (installé depuis un marketplace), `cli` (binaire dans le PATH), `folder` (un vault Obsidian, ce sont des fichiers Markdown : autoriser le dossier suffit, pas de serveur).
- Les plugins officiels plutôt que `claude mcp add` brut : Notion, Atlassian, Linear et Slack ont chacun le leur dans le marketplace d'Anthropic, qui gère les particularités de chaque serveur (l'app Slack enregistrée).
- GitHub et GitLab d'abord via `gh` et `glab` : une CLI couvre PR, issues, CI et releases. Le serveur MCP de GitHub n'est proposé que si `gh` ne peut pas être installé.
- Caveman n'a pas de hook : le hook de session injecte « actif par défaut, prose complète pour… » quand le profil le choisit.
- La règle de commit, l'absence de trailer et le contrôle des commits sont des défauts de l'outil : le hook donne `commits.md` à Claude, doctor désactive l'`attribution` de Claude Code sauf si une couche met `commits.attribution: true` (sans ça, les instructions de Claude Code ajoutent `Co-Authored-By` quoi que dise la règle), et installe le hook commit-msg sauf si `commits.check` vaut false.

- Les défauts git viennent des projets de l'auteur : Conventional Commits, tags `vX.Y.Z`, `feat` fait monter la mineure et `fix` le patch, et avant la 1.0 un changement cassant ne fait monter que la mineure. Issues : un titre en phrase orientée utilisateur, un paragraphe de contexte, `## Behaviour`, `## Still open`.
- Le hook de session lance `git` (local, ~20 ms) pour dire à Claude où vont les issues et si une release est due : le seul sous-processus qu'il s'autorise.
- Les propositions d'issue et de release sont des consignes dans le contexte de session, pas des hooks sur chaque message : Claude juge bien mieux qu'une recherche de mots-clés ce qui « ne se fait pas maintenant ».
- `labels --fix` ajoute des labels à un repo, il n'en supprime jamais.
- Une couche de dossier cassée (équipe ou locale) est toujours ignorée en entier, mais les issues et les releases sont coupées là où elle s'applique : l'ignorer seulement ramènerait les règles plus souples du dessous. Quand son `match` est illisible, c'est partout. Un profil cassé ne coupe rien : il est à l'utilisateur, ce n'est pas la règle d'un dossier.
- Le contrôle couvre les serveurs MCP GitHub et GitLab d'après leur nom (qui contient `github` ou `gitlab`), pas Jira ni Linear : `git.issues` concerne les issues du repo. Un appel MCP, `gh -R` ou `gh api` nomme un repo distant : les règles sont donc celles du dossier de la session ou de la commande.
- Les modèles de docs sont en anglais seulement : un jumeau traduit est une habitude personnelle, il vit dans le `templates/` d'une couche. L'audit ne compare les jumeaux que si les modèles résolus en ont.

- Le CHANGELOG et les tests se rattrapent dans une passe, jamais imposés à chaque commit : le vrai travail a des corrections rapides et pas très propres, et un barrage qu'on contourne avec `--no-verify` est pire que rien. Le hook commit-msg ne vérifie que le format du message. La passe marque les commits faits après la dernière modification de CHANGELOG.md : un indice simple et honnête ; lire ce que dit déjà `## Unreleased` revient à Claude.
- Un changement « a un test » quand il touche un chemin de test ou ajoute du code de test (`#[test]`, `func Test`, `it(`…) : le chemin seul rate les tests Rust écrits à côté du code.

- L'installation détecte avant de demander : une question évitée vaut plus qu'une supposition un peu meilleure, que l'utilisateur corrige plus tard en le demandant. Détectés : l'hébergeur (remotes du repo et de ses voisins), les langages (fichiers suivis par git ; un langage doit avoir 3 fichiers ou être le principal), les vaults Obsidian (la liste qu'Obsidian tient lui-même), l'expérience (plugins installés, projets dans `~/.claude/projects`).

## Pièges

- Un nouveau plugin ne se charge qu'après un redémarrage de Claude Code.
- `claude mcp list` vérifie la santé de chaque serveur : ~5 s, trop lent pour le hook de session.
- glab n'a pas de commande d'installation documentée pour Windows ou Linux : le catalogue renvoie vers sa page d'installation.

## Vérifié, par OS

| OS | État |
|---|---|
| macOS | tests, `claude plugin validate`, scan, doctor, plan, session-start lancés sur une vraie config |
| Linux | pas encore lancé ; la découverte des vaults Obsidian lit `~/.config/obsidian/obsidian.json` (et les copies Flatpak et Snap), non vérifié sur un vrai Linux |
| Windows | pas encore lancé |

« La CI compile » veut seulement dire que ça compile.
