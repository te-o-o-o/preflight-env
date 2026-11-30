<h1 align="center">preflight-env</h1>

<p align="center">La checklist de votre agent avant le décollage. Répondez à quelques questions, obtenez un Claude Code qui connaît vos outils, et une vérification à chaque session qu'ils marchent encore. Turbulences non incluses.</p>

<p align="center"><sub>v0.1.0 · plugin Claude Code · Node (stdlib seule) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#fonctionnalités">Fonctionnalités</a> · <a href="#installation">Installation</a> · <a href="#utilisation">Utilisation</a> · <a href="#développement">Développement</a> · <a href="README.md">English</a></p>

## Fonctionnalités

- **Un questionnaire d'installation.** `/preflight` demande où vivent votre code, vos docs, vos tâches et le chat de l'équipe, comment Claude doit travailler avec vous et quels langages vous écrivez, puis propose exactement quoi installer. Rien ne se passe avant votre accord.
- **Il connaît les outils.** GitHub et GitLab via leurs CLI (`gh`, `glab` ; le serveur MCP de GitHub en secours), Obsidian, Notion, Confluence, Jira, Linear, Slack via leurs serveurs officiels, ponytail, caveman, rtk, des plugins d'UI et 12 serveurs de langage. Déjà connecté via claude.ai ? Il le voit et n'installe rien.
- **Vérifié à chaque démarrage.** Un hook contrôle vos outils en ~0,1 s et dit à Claude ce qui est cassé, pour qu'il propose la correction.
- **Des plugins qui marchent vraiment.** `doctor` vérifie que chacun est installé, activé, que ses manifests sont valides et que les programmes qu'il appelle existent, et lance des smoke tests (ponytail doit afficher sa bannière). Il repère aussi les dépendances cachées, comme rtk qui a besoin d'un vrai binaire `rg`.
- **Des commits propres par défaut.** Conventional Commits sur une ligne, et pas de trailer `Co-Authored-By` : vos commits sont à vous. Passez à un format avec corps, ou à vos propres règles, en une question.
- **Un git qui roule tout seul.** Parlez d'un bug ou d'une idée que vous ne traitez pas maintenant et Claude propose d'ouvrir l'issue, dans votre format, avec le bon label (`bug`, `enhancement`, `documentation`, `question`, plus les vôtres). Terminez un travail et il propose la release : prochaine version calculée depuis vos commits (`feat` mineure, `fix` patch), brouillon du CHANGELOG, puis tag et push seulement avec votre accord. Il repère même une version du CHANGELOG jamais taguée.
- **Vos secrets restent les vôtres.** Connexions et tokens sont des étapes que vous lancez vous-même ; rien ne demande un token dans le chat ni ne l'écrit dans un fichier.
- **Prudent.** Chaque modification de `settings.json` ou `CLAUDE.md` est sauvegardée avant ; `plan` montre tout avant que `apply` ne le fasse.
- **Templates de doc et audit.** Des modèles par défaut viennent avec le plugin, les vôtres vivent dans votre profil ; `audit` vérifie un repo ou un dossier entier.
- **Votre profil vous appartient.** Les réponses vivent dans `~/.config/preflight-env/`, hors du plugin : gardez-le dans git et retrouvez la même config sur chaque machine.

## Installation

Dans Claude Code :

```
/plugin install preflight-env --marketplace te-o-o-o/preflight-env
```

Redémarrez Claude Code, puis lancez `/preflight`. Nécessite Node 18+ (déjà présent si vous utilisez des plugins comme ponytail ou playwright).

## Utilisation

| Dans Claude Code | Rôle |
|---|---|
| `/preflight` | le questionnaire sur une nouvelle machine, `doctor` ensuite |
| `/preflight doctor` | ce qui marche, ce qui ne marche pas, et la correction |
| `/preflight set` | changer une chose (ajouter Linear, passer ponytail en lite…) |
| `/preflight templates` | personnaliser les templates de doc |
| `/preflight audit` | vérifier vos projets contre les templates |
| `/release` | proposer la prochaine version, puis bump, changelog, tag, push |
| `/issue` | ouvrir une issue depuis la conversation, ou fermer celle qu'un commit règle |

Le même moteur tourne dans un terminal : `node bin/preflight.mjs scan | doctor | plan | apply [--dry-run] | audit [dossier] [--all] | release [dossier] | labels [dossier] [--fix]`.

Le profil, `~/.config/preflight-env/` (ou `$PREFLIGHT_PROFILE`) :

| Fichier | Contient |
|---|---|
| `config.json` | vos réponses : langue, niveau, les outils choisis et leurs réglages, vos habitudes git et vos labels |
| `conventions.md` | facultatif : vos règles, importées dans chaque session depuis `~/.claude/CLAUDE.md` |
| `templates/` | facultatif : vos templates de doc, à la place de ceux par défaut |

Ajouter un outil : `catalog.json` décrit chacun (`plugin`, `cli` ou `folder`). Les pull requests sont bienvenues ; pour un outil que vous seul utilisez, ajoutez-le sous `catalog` dans votre `config.json`.

## Développement

`node --test bin/`, `claude plugin validate .`, et `claude --plugin-dir .` pour essayer un changement. Décisions et pièges dans [docs/notes.fr.md](docs/notes.fr.md).

## Licence

MIT, voir [LICENSE](LICENSE).
