# Notes

## Décisions

- Pas de plugin maison : des skills liés dans `~/.claude/skills` et un hook dans `settings.json` se modifient en direct, alors qu'un plugin est copié dans le cache et doit être réinstallé à chaque changement.
- Un seul pointeur, `~/.claude/agent-env` → ce repo : les skills et le hook ne dépendent jamais de l'endroit où le repo est cloné.
- Pas de skill de commit : `CONVENTIONS.md` est chargé à chaque session, donc le format est toujours là ; le réglage `attribution` supprime le trailer que Claude Code ajoutait malgré lui.
- Caveman n'a pas de hook (seulement un skill) : le hook de démarrage injecte la règle « actif par défaut ».
- Ponytail s'active lui-même par son propre hook SessionStart ; on se contente de le vérifier et d'exécuter ce hook comme smoke test.
- L'audit suit les templates : changer un titre dans `templates/` change ce que l'audit exige.

## Pièges

- Un plugin installé ne prend effet qu'après un redémarrage de Claude Code.

## Vérifié, par OS

| OS | État |
|---|---|
| macOS | tests, doctor, audit, install --dry-run lancés |
| Linux | pas encore lancé |
| Windows | pas encore lancé (symlinks : les dossiers passent par des jonctions, les fichiers demandent le mode développeur) |

« La CI compile » veut seulement dire que ça compile.
