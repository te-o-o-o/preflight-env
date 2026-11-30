<h1 align="center">agent-env-configurator</h1>

<p align="center">Le même Claude Code à chaque session, sur chaque machine. Votre agent arrête enfin d'oublier comment vous travaillez.</p>

<p align="center"><sub>pas encore publié · Node (stdlib seule) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#fonctionnalités">Fonctionnalités</a> · <a href="#installation">Installation</a> · <a href="#utilisation">Utilisation</a> · <a href="#développement">Développement</a> · <a href="README.md">English</a></p>

## Fonctionnalités

- **Un seul fichier de config.** `config.json` contient caveman, le niveau de ponytail, rtk, l'attribution des commits et la liste des plugins.
- **Vérifié à chaque démarrage.** Un hook contrôle rtk, les plugins et les réglages en ~0,1 s, et dit à l'agent ce qui ne va pas pour qu'il propose de corriger.
- **Des plugins qui marchent vraiment.** `doctor` vérifie que chaque plugin est installé, activé comme prévu, que ses manifests sont valides et ses interpréteurs présents, et lance un smoke test (le hook d'activation de ponytail affiche sa bannière). Les manquants s'installent sur demande.
- **Caveman par défaut, de la vraie prose quand ça compte.** Réponses courtes, sauf pour les revues, l'architecture, les incidents et ce que vous demandez d'expliquer.
- **Templates de doc et audit.** `templates/` décrit ce que chaque projet doit avoir ; `audit` vérifie un repo ou un dossier entier.
- **Interactif.** Le skill `/env` modifie réglages, plugins et templates par questions.
- **Prudent.** `install` sauvegarde chaque fichier remplacé dans `~/.claude/backups/` et propose `--dry-run`.

## Installation

Nécessite Node 18+ et [Claude Code](https://claude.com/claude-code).

```sh
git clone https://github.com/te-o-o-o/agent-env-configurator
cd agent-env-configurator
node bin/agent-env.mjs install --dry-run   # voir ce qui changerait
node bin/agent-env.mjs install
node bin/agent-env.mjs plugins --fix       # installer les plugins de config.json
```

Adaptez d'abord `config.json` : les plugins, le nom d'auteur et le `CONVENTIONS.md` global sont ceux de l'auteur.

## Utilisation

Dans Claude Code : `/env` (état), ou demandez de changer un réglage, d'ajouter un plugin, de modifier un template ou d'auditer vos projets.

En ligne de commande, `node bin/agent-env.mjs` :

| Commande | Rôle |
|---|---|
| `doctor` | tout vérifier, lancer les smoke tests des plugins |
| `install [--dry-run]` | lier les fichiers globaux et les skills dans `~/.claude`, appliquer les réglages |
| `plugins [--fix] [id...]` | lister, ou installer et activer, les plugins qui diffèrent de `config.json` |
| `audit [dossier] [--all]` | vérifier un projet, ou chaque repo git du dossier, contre `templates/` |
| `session-start` | la sortie du hook SessionStart |

Le repo reste vivant : `~/.claude/agent-env` pointe dessus, un `git pull` suffit sur une autre machine.

## Développement

`node --test bin/`. Décisions et pièges dans [docs/notes.fr.md](docs/notes.fr.md).

## Licence

MIT, voir [LICENSE](LICENSE).
