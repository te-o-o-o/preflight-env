<h1 align="center">preflight-env</h1>

<p align="center">La checklist de votre agent avant le décollage. Répondez à quelques questions, obtenez un Claude Code qui connaît vos outils, et une vérification à chaque session qu'ils marchent encore. Turbulences non incluses.</p>

<p align="center"><sub>v0.1.0 · plugin Claude Code · Node (stdlib seule) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#fonctionnalités">Fonctionnalités</a> · <a href="#installation">Installation</a> · <a href="#utilisation">Utilisation</a> · <a href="#développement">Développement</a> · <a href="README.md">English</a></p>

## Fonctionnalités

- **Une installation qui demande peu.** `/preflight` détecte ce qu'il peut (votre hébergeur de code depuis les remotes de vos repos, vos langages depuis les fichiers du projet, votre vault Obsidian, votre habitude de Claude Code), demande le reste en deux ou trois tours (docs, tâches, chat, travail d'interface, dossiers aux règles différentes), puis propose exactement quoi installer. Ponytail, caveman et rtk viennent par défaut. Rien ne se passe avant votre accord.
- **Il connaît les outils.** GitHub et GitLab via leurs CLI (`gh`, `glab` ; le serveur MCP de GitHub en secours), Obsidian, Notion, Confluence, Jira, Linear, Slack via leurs serveurs officiels, ponytail, caveman, rtk, des plugins d'UI et 12 serveurs de langage. Déjà connecté via claude.ai ? Il le voit et n'installe rien.
- **Vérifié à chaque démarrage.** Un hook contrôle vos outils en ~0,1 s, affiche la config en vigueur pour le dossier où vous êtes (couches, outils, issues, releases, contrôle des commits, release due) et dit à Claude ce qui est cassé, pour qu'il propose la correction. `"summary": false` le rend silencieux.
- **Des plugins qui marchent vraiment.** `doctor` vérifie que chacun est installé, activé, que ses manifests sont valides et que les programmes qu'il appelle existent, et lance des smoke tests (ponytail doit afficher sa bannière). Il repère aussi les dépendances cachées, comme rtk qui a besoin d'un vrai binaire `rg`.
- **Des commits propres par défaut.** Conventional Commits sur une ligne, pas de trailer `Co-Authored-By`, et un contrôle `commit-msg` qui refuse le reste (laissé de côté dans les repos qui gèrent leurs propres hooks). Votre propre règle tient dans un fichier Markdown. Claude montre les commits qu'il propose, message et fichiers, et attend votre accord (`"commits": { "propose": false }` pour s'en passer).
- **Un git qui roule tout seul.** Parlez d'un bug ou d'une idée que vous ne traitez pas maintenant et Claude propose d'ouvrir l'issue, dans votre format, avec le bon label (`bug`, `enhancement`, `documentation`, `question`, plus les vôtres). Terminez un travail et il propose la release : prochaine version calculée depuis vos commits (`feat` mineure, `fix` patch), brouillon du CHANGELOG, puis tag et push seulement avec votre accord. Il repère même une version du CHANGELOG jamais taguée.
- **Une passe de CHANGELOG, jamais un barrage.** Les commits rapides et pas très propres restent possibles : `/changelog` rattrape après coup, depuis les commits visibles pour l'utilisateur arrivés après la dernière modification du CHANGELOG, rédigé pour l'utilisateur, son jumeau traduit compris quand il existe, et suggère des tests de régression pour les corrections qui n'en ont pas. Doctor le signale, la release le fait en premier ; rien ne bloque jamais un commit pour ça.
- **Vos secrets restent les vôtres.** Connexions et tokens sont des étapes que vous lancez vous-même ; rien ne demande un token dans le chat ni ne l'écrit dans un fichier.
- **Prudent.** Chaque modification de `settings.json` ou `CLAUDE.md` est sauvegardée avant ; `plan` montre tout avant que `apply` ne le fasse.
- **Templates de doc et audit.** Des modèles par défaut viennent avec le plugin, les vôtres vivent dans votre profil ; `audit` vérifie un repo ou un dossier entier.
- **Des couches, une seule règle.** Des défauts stricts, votre profil par-dessus, puis des couches équipe et par dossier (votre dossier pro peut avoir d'autres règles que vos projets perso), toutes fusionnées de la même façon et vérifiées par un schéma. Gardez votre profil dans git et retrouvez la même config sur chaque machine. Les règles d'un dossier tiennent d'où que Claude soit lancé : la session lui dit quels dossiers ont d'autres règles, et un hook refuse une issue, une release ou un tag dans un dossier où c'est coupé.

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
| `/changelog` | la passe de CHANGELOG : changements manquants, tests suggérés pour les corrections |
| `/issue` | ouvrir une issue depuis la conversation, ou fermer celle qu'un commit règle |

Le même moteur tourne dans un terminal : `node bin/preflight.mjs scan | doctor | plan | apply [--dry-run] | audit [dossier] [--all] | release [dossier] | changelog [dossier] | labels [dossier] [--fix] | config [clé] | validate`.

## Configuration

Quatre couches de même forme ; la dernière qui s'applique gagne :

| Couche | Où | Pour |
|---|---|---|
| outil | `defaults/` du plugin | des défauts stricts : Conventional Commits sur une ligne, sans trailer, contrôle des commits actif |
| profil | `~/.config/preflight-env/` | vous, partout |
| équipe | `<repo>/.preflight/` | une équipe qui le commite dans un repo |
| local | `~/.config/preflight-env/projects/<nom>/` | vous, sur les dossiers listés dans son `match`, sans toucher aux repos |

Chaque couche peut contenir :

| Fichier | Contient |
|---|---|
| `preflight.json` | les réglages : langue, outils et leurs réglages, `commits`, `git` (issues, releases, tag, types de commit, labels), `audit` |
| `catalog.json` | vos propres outils, même forme que `defaults/catalog.json` |
| `conventions.md` | vos règles, données à Claude à chaque session |
| `commits.md` | la règle de commit |
| `issues/<type>.md` | les modèles d'issue (`bug`, `enhancement`, ou vos propres types) |
| `templates/…` | les modèles de doc, vérifiés par `audit` |

Une seule règle partout : les objets fusionnent clé par clé, les valeurs remplacent, `null` supprime ; un fichier remplace celui du même chemin en dessous, et `"files": { "templates/CLAUDE.md": null }` en retire un. `schema.json` liste toutes les clés : une faute de frappe est une erreur avec suggestion, pas un réglage ignoré en silence. `preflight config` montre chaque valeur et la couche d'où elle vient. Pareil pour un outil : `"tools": { "jira": {} }` dans la couche de votre dossier pro, et Claude utilise Jira là et nulle part ailleurs ; il reste installé une seule fois pour toute la machine.

Un dossier pro sans issues, sans releases, sans contrôle des commits et sans vos conventions perso, sans rien écrire dans les repos de l'équipe :

```json
// ~/.config/preflight-env/projects/work/preflight.json
{ "match": ["~/work"], "git": { "issues": false, "releases": false }, "commits": { "check": false },
  "files": { "conventions.md": null, "templates": null } }
```

Ajouter un outil pour tout le monde : une pull request sur `defaults/catalog.json`.

## Développement

`node --test bin/`, `claude plugin validate .`, et `claude --plugin-dir .` pour essayer un changement. Décisions et pièges dans [docs/notes.fr.md](docs/notes.fr.md).

## Licence

MIT, voir [LICENSE](LICENSE).
