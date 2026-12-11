# Moteur EFX™ (`@immsy/efx-engine`)

*Conçu par **Ramona Adriana Olteanu**.* · [English version](./README.md)

**Un moteur déterministe qui adapte une interface humain–machine à l'état
momentané de la personne qui l'utilise.**

EFX transforme des signaux hétérogènes et horodatés (télémétrie d'interaction,
capteurs physiologiques facultatifs, contexte) en un **niveau d'adaptation
gradué (0 à 3)** et en un ensemble borné d'adaptations que l'application hôte
applique : simplifier un écran, agrandir un texte, ralentir une consigne
vocale, proposer de l'aide, réduire les notifications, etc.

EFX est indépendant du domaine : le moteur ne sait pas si l'hôte est une page
web, une borne, un écran de véhicule, un poste industriel ou un assistant
vocal. C'est l'hôte qui choisit les signaux fournis et ce que signifie chaque
niveau.

## Pourquoi EFX

La plupart des interfaces se comportent de la même façon, que la personne soit
reposée ou épuisée, concentrée ou surchargée. Celles qui s'adaptent le font
souvent de façon opaque, sans limites et sans retour possible. EFX est une
brique ouverte et déterministe pour l'approche inverse : **n'adapter que si
les mesures sont fiables, un pas à la fois, dans des limites explicites,
toujours de façon réversible, et en gardant la trace de chaque décision.**

## Applications potentielles

EFX est conçu pour toute interface humain–machine. Domaines possibles : bornes
publiques et libre-service, accessibilité et interfaces inclusives, postes de
travail et salles de supervision, infodivertissement et autres écrans
embarqués non liés à la sécurité, interfaces industrielles, assistants vocaux,
environnements immersifs (XR), logiciels d'apprentissage et de formation.

Ce sont des **usages visés, pas des déploiements validés** : EFX n'a été
exercé que sur des données synthétiques et des interfaces simulées.

> **Statut : prototype de recherche.** Tous les tests et démonstrations
> utilisent des **données synthétiques**. Aucun capteur réel, aucune étude avec
> des utilisateurs, aucune certification. Le profil de démonstration fourni
> n'est **validé pour aucun usage réel**.
>
> Version du paquet : 0.2.0. Chaque décision indique l'identifiant de moteur
> `0.2.0-fidele` (`decision.version`), conservé pour que les traces de
> démonstration restent reproductibles à l'identique.

## Fonctionnalités

| Mécanisme | Ce qu'il garantit |
|---|---|
| **Registre des signaux** | Seuls les signaux déclarés sont acceptés ; les valeurs impossibles sont rejetées avec un motif, jamais en silence. |
| **Normalisation et filtrage** | Plages physiques déclarées, filtre de Hampel, fenêtre temporelle en millisecondes, lissage EMA. |
| **Fusion pondérée par la confiance** | La contribution de chaque signal dépend de sa confiance. Les modalités absentes sont écartées : **aucune valeur inventée**. |
| **Abstention sous θ** | Si la confiance des capteurs passe sous θ, ou si trop peu de modalités sont utilisables, le moteur n'adapte **rien** et dit pourquoi. |
| **Niveaux 0 à 3 à double seuil** | Seuils d'entrée et de sortie distincts, durée minimale, un niveau à la fois : aucun clignotement autour d'un seuil. |
| **Retour exact** | En descendant, le moteur retire exactement les adaptations des niveaux quittés, chacune avec sa cause. |
| **Adaptations bornées** | Intensités dans [0, 1], délais de répétition, nombre maximal d'adaptations simultanées. |
| **Rétroaction** | Les résultats déclarés (`error`, `helped`, `not-helped`…) sont mesurés avant et après ; les seuils peuvent être ajustés par une règle bornée, journalisée et annulable. **Ni apprentissage automatique, ni LLM.** |
| **Objectif de latence** | Latence par décision, P50/P95 glissants, budget explicite ; les dépassements sont signalés. |
| **Déterminisme et traçabilité** | Mêmes entrées et même horloge : mêmes décisions, mêmes traces, mêmes empreintes. Chaque décision est chaînée dans un journal d'audit qui détecte les altérations. |

Une couche autonome (`mechanisms.EfxMechanisms`) expose la porte θ et les
niveaux pour les hôtes qui ont déjà leur propre estimateur ; la personne peut y
désactiver les adaptations pour la session ou revenir à l'interface standard.

## Installation

```sh
npm install @immsy/efx-engine
```

Prérequis : Node.js 18 ou plus, ou un navigateur récent. Depuis les sources :

```sh
git clone https://github.com/immsyyou/efx-engine.git
cd efx-engine
npm ci
npm run build
npm test
```

Exemple complet, démonstration et guide d'intégration : voir le
[README anglais](./README.md) et [`docs/INTEGRATION.md`](./docs/INTEGRATION.md).

## Limites

- **Données synthétiques uniquement** : ni capteurs réels, ni essais avec des
  personnes, ni bénéfice mesuré.
- **Paramètres non validés** : θ, seuils, poids et durées du profil de
  démonstration sont provisoires.
- **Aucune certification**, aucune conformité réglementaire revendiquée. EFX
  n'est pas une fonction de sécurité et ne doit commander aucune fonction de
  sécurité.
- La reconnaissance des émotions n'est **pas** un objectif et elle est
  désactivée. Le profil de démonstration calcule toutefois un axe « stress » à
  partir de signaux physiologiques.

## Usage responsable

EFX sert à rendre une interface plus facile à utiliser **pour la personne qui
l'utilise**. Ne l'utilisez pas pour surveiller, noter ou profiler des
personnes, inférer des émotions ou manipuler des comportements. Dans l'Union
européenne, l'inférence des émotions à partir de données biométriques est
interdite au travail et dans l'enseignement (AI Act, art. 5(1)(f)).

## PHENOR — licences industrielles et OEM

EFX est open source. **PHENOR** est une technologie distincte et
**propriétaire** de la même conceptrice, complémentaire d'EFX et destinée aux
produits industriels et embarqués. PHENOR ne fait pas partie de ce dépôt et
n'est pas nécessaire pour utiliser EFX.

PHENOR est disponible dans le cadre d'**accords de licence industrielle et
OEM**. Contact commercial : **info@immsy.com**.

## Soutenir EFX

EFX est libre d'utilisation sous licence MIT. S'il vous est utile, vous pouvez
soutenir volontairement son développement via
[GitHub Sponsors](https://github.com/sponsors/immsyyou). Ce soutien est
facultatif et ne confère aucun droit sur le projet.

## Licence

MIT. Voir [LICENSE](./LICENSE). Licences des bibliothèques tierces :
[THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

Copyright (c) 2025–2026 Ramona Adriana Olteanu. Contact : info@immsy.com
