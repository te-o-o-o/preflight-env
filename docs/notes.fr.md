# Notes

## Décisions

- Un plugin pour le code, un profil dans `~/.config/preflight-env/` pour les données de l'utilisateur : le cache des plugins est remplacé à chaque mise à jour, le profil se modifie en direct et peut être un repo git.
- Le questionnaire est un skill (Claude pose les questions via AskUserQuestion), pas un assistant en terminal : aucun code d'interface, et Claude peut expliquer chaque option à un débutant. La CLI fait la partie déterministe (scan, plan, apply).
- Trois types d'outils : `plugin` (installé depuis un marketplace), `cli` (binaire dans le PATH), `folder` (un vault Obsidian, ce sont des fichiers Markdown : autoriser le dossier suffit, pas de serveur).
- Les plugins officiels plutôt que `claude mcp add` brut : Notion, Atlassian, Linear et Slack ont chacun le leur dans le marketplace d'Anthropic, qui gère les particularités de chaque serveur (l'app Slack enregistrée).
- GitHub et GitLab d'abord via `gh` et `glab` : une CLI couvre PR, issues, CI et releases. Le serveur MCP de GitHub n'est proposé que si `gh` ne peut pas être installé.
- Les conventions sont importées depuis `~/.claude/CLAUDE.md` (`@~/.config/preflight-env/conventions.md`) plutôt qu'injectées par le hook : pas de limite à 10 000 caractères, et l'utilisateur voit d'où elles viennent.
- Caveman n'a pas de hook : le hook de session injecte « actif par défaut, prose complète pour… » quand le profil le choisit.
- Le format de commit et l'absence de trailer sont des défauts de l'outil, pas d'un profil : le hook injecte le format (`commitStyles` dans `catalog.json`, `conventional` sauf si le profil en choisit un autre ou `none`), et doctor désactive l'`attribution` de Claude Code sauf si le profil met `commits.attribution: true`. Sans ce réglage, les instructions de Claude Code ajoutent `Co-Authored-By` quoi que dise le format.

## Pièges

- Un nouveau plugin ne se charge qu'après un redémarrage de Claude Code.
- `claude mcp list` vérifie la santé de chaque serveur : ~5 s, trop lent pour le hook de session.
- glab n'a pas de commande d'installation documentée pour Windows ou Linux : le catalogue renvoie vers sa page d'installation.

## Vérifié, par OS

| OS | État |
|---|---|
| macOS | tests, `claude plugin validate`, scan, doctor, plan, session-start lancés sur une vraie config |
| Linux | pas encore lancé |
| Windows | pas encore lancé |

« La CI compile » veut seulement dire que ça compile.
