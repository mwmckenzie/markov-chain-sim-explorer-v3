# Markov Chain Sim Explorer v3

Look inside an epidemic model while it runs. 102 parts count people, split them up and pass them along, day by day. Click any part to see its numbers over time.

**[Open the explorer](https://mwmckenzie.github.io/markov-chain-sim-explorer-v3/)**

![The whole network on day 85: dashed lines show where people are moving, and an open chart shows the number of exposed people rising](public/docs/explorer.png)

This is the web version of the [Unity explorer from 2023 (v2)](https://github.com/mwmckenzie/markov-chain-sim-explorer-v2). It runs the same model with the same look and controls, without Unity: a small page instead of a 25 MB app, and it works on phones too.

## How to use it

| To do this | Do that |
| --- | --- |
| run one day | click **Step** |
| run seven days | click **Multi-Step** |
| move around | drag with the left or right mouse button, or with two fingers |
| zoom | hold **Ctrl** and scroll (in full screen, just scroll), or pinch |
| see everything | click **Whole network** |
| see a part's numbers | click the part, then the **i** above it |
| move a part | drag it (on a phone, tap it first) |
| let a part find its own place | click it, then its lock |
| start again | reload the page |

Thick dashes mean that many people are moving. The busiest part of the network is at the top left.

## The parts

The model is built from eight kinds of parts, joined by connectors. Each part does a single simple job:

| Part | Looks like | What it does |
| --- | --- | --- |
| Node | white circle | holds a group of people |
| Splitter | orange triangle | sends people different ways |
| Sensor | light blue pentagon | reads a number without changing it |
| Dual sensor | pink pentagon | reads two numbers and combines them |
| Adjuster | pink outlined diamond | changes the chance on a connector while the model runs |
| Pump | green diamond | gets a number and moves that many people |
| Source | green hexagon | holds a setting |
| Sink | red hexagon | adds up what flows in |

Here they make a SEIR model of an epidemic (susceptible, exposed, infectious, recovered), with hospital, vaccination and testing. Five more parts, far to the right, count the days.

It is a [Markov chain](https://en.wikipedia.org/wiki/Markov_chain): where people go next depends only on where they are now, not on how they got there. It's a model for exploring, not a forecast of a real disease.

## Does it give the same numbers as the Unity version?

Yes. The network and its settings were taken from the published v2 app, and the C# engine was ported with its order of events and its single-precision arithmetic.

To check it, the v2 app ran in a browser while the numbers of every part were read from its memory. Given the same random draws, this version reproduces all of them exactly: three runs of 210 days, with 78,000 numbers each. One of those runs is part of the tests. With its own dice, every run is different, as in v2.

## Run it on your own computer

Needs [Node.js](https://nodejs.org) 22 or later.

```sh
npm install
npm run dev
```

`npm test` checks the engine. `npm run build` followed by `npm run test:browser` checks the page in Chrome. Every push to `main` is tested and published.

| File | What it holds |
| --- | --- |
| `src/data/model.json` | the network: parts, places, settings and lines |
| `src/machine.ts` | the engine |
| `src/network.ts` | drawing and looking around |
| `src/chart.ts` | the chart of a part |
| `src/main.ts` | panels, mouse and touch |

## Related projects

- [Markov Metro](https://mwmckenzie.github.io/markov-metro-prototype/): the friendly version, drawn as a subway map.
- [MarkovChainSim](https://github.com/mwmckenzie/MarkovChainSim): the source of the simulation engine.
- [Modeling Uncertainty](https://mwmckenzie.github.io/modeling-uncertainty/): where it began in 2020, with the same outbreak run 1,000 times.

Created by Matthew McKenzie. Licensed under the [GPL-3.0](LICENSE). The fonts are Overpass, Open Sans, Arimo and Roboto Condensed, from [Fontsource](https://fontsource.org), under the [SIL Open Font License](public/font-licenses.txt).
