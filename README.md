# Markov Chain Sim Explorer v3

Look inside an epidemic model while it runs. 110 parts count people, split them up and pass them along, day by day. Click any part to see its numbers over time.

**[Open the explorer](https://mwmckenzie.github.io/markov-chain-sim-explorer-v3/)**

![The whole network on day 84, with curved dashed lines where people are moving. A window compares exposed, symptomatic and asymptomatic people over time](public/docs/explorer.png)

This is the web version of the [Unity explorer from 2023 (v2)](https://github.com/mwmckenzie/markov-chain-sim-explorer-v2). It runs the same model without Unity: a small page instead of a 25 MB app, with a new look, readable names, better charts, a slider for every setting, and vaccinations. It works on phones too.

## How to use it

| To do this | Do that |
| --- | --- |
| run the model | click **Play**, or run **1 day** or **7 days** at a time (**−** and **+** change the 7) |
| start again | click **Reset** |
| move around | drag, or use two fingers |
| zoom | hold **Ctrl** and scroll (in full screen, just scroll), pinch, or use **−** and **+** at the top |
| see a part's numbers | click it, or type its name under **Find a part** |
| read a day in the chart | point at it, or use the arrow keys |
| compare parts | choose up to three more under **Compare with…** |
| resize the chart window | drag any edge or corner; drag the title to move it |
| move a part | drag it (on a phone, tap it first) |
| let a part find its own place | click it, then the lock |

Thick dashes mean that many people are moving.

The panel at the left has three tabs:

- **Key**: what the shapes mean. Click one to pick out all parts of that kind.
- **Model**: speed, days per long step, how easily the disease spreads, how many people are exposed at the start, repeating the same run, and a download of all numbers as CSV. **All settings…** opens a window with a slider for everything, sorted by kind of part.
- **View**: names, numbers, lines and moving dashes on or off, and the size of the panels.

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

### Settings

- **Nodes**: how many people each group has at the start. The total is always 100,000. When you move one group, susceptible, recovered and vaccinated people make room in proportion to their size, unless you hold them with the lock.
- **Sources**: how many people one infectious person infects a day, and how many people get vaccinated for each positive test.
- **Splitters**: the chances of the disease, of losing protection, of being tested, and of wrong test results.
- **Adjusters**: the limits for testing and vaccination.

People at the start count from the next reset. Everything else works at once.

### Vaccinations

Version 2 had a group for vaccinated people, but no way into it. Here susceptible and recovered people get vaccinated, and the more tests come back positive, the more want it:

> vaccinated in a day = vaccination rate × positive tests, for 100,000 people who could get one

The model follows that number with a delay of about a week, up to a limit of 1 % of a group in a day. The rate starts at 5. These are averages of four runs each:

| Vaccination rate | Vaccinated after a year | Most in one day | Infected in the first year |
| --- | --- | --- | --- |
| 0 (as in version 2) | 0 % | 0 | 27,000 |
| 1 | 9 % | 250 | 25,500 |
| 2 | 17 % | 430 | 24,400 |
| **5** | **32 %** | **850** | **22,300** |
| 10 | 39 % | 930 | 21,200 |
| 20 | 44 % | 930 | 19,700 |

It is a [Markov chain](https://en.wikipedia.org/wiki/Markov_chain): where people go next depends only on where they are now, not on how they got there. It's a model for exploring, not a forecast of a real disease.

## Does it give the same numbers as the Unity version?

Yes. The network and its settings were taken from the published v2 app, and the C# engine was ported with its order of events and its single-precision arithmetic.

To check it, the v2 app ran in a browser while the numbers of every part were read from its memory. Given the same random draws, this version reproduces all of them exactly: three runs of 210 days, with 78,000 numbers each. One of those runs is part of the tests. With its own dice, every run is different, as in v2.

Vaccinations are new in this version. To run the model of v2, set the vaccination rate to 0. All other settings start at the values of v2.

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
| `src/data/layout.json` | places that changed since the lines are curved |
| `src/vaccination.ts` | the parts of the vaccination branch |
| `src/machine.ts` | the engine |
| `src/settings.ts`, `src/tuner.ts` | everything that can be set, and its window |
| `src/names.ts` | readable names for the labels of the Unity scene |
| `src/curves.ts` | the shape of the lines |
| `src/network.ts` | drawing and looking around |
| `src/chart.ts`, `src/inspector.ts` | the chart and its window |
| `src/main.ts` | panels, settings, mouse and touch |

### How the lines are bent

Every connector is one smooth curve through three places: its sender, itself and its receiver. Two Bézier curves meet at the connector with the same direction, so there is no corner. If the connector lies well beside the straight way, the directions are those of the circle through the three places, which gives an arc. If it lies close to the straight way, the line leaves and arrives along the main direction (sideways or upright), which gives an S. In between, the two are mixed, so nothing jumps while a part is dragged.

## Related projects

- [Markov Metro](https://mwmckenzie.github.io/markov-metro-prototype/): the friendly version, drawn as a subway map.
- [MarkovChainSim](https://github.com/mwmckenzie/MarkovChainSim): the source of the simulation engine.
- [Modeling Uncertainty](https://mwmckenzie.github.io/modeling-uncertainty/): where it began in 2020, with the same outbreak run 1,000 times.

Created by Matthew McKenzie. Licensed under the [GPL-3.0](LICENSE). The font is [Overpass](https://github.com/RedHatOfficial/Overpass), under the [SIL Open Font License](public/font-licenses.txt).
