# Markov Chain Sim Explorer v3

Look inside an epidemic model while it runs. 107 parts count people, split them up and pass them along, day by day. Click any part to see its numbers over time.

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

Point at a slider to see where its number comes from.

People at the start count from the next reset. Everything else works at once.

### Vaccinations

Version 2 had a group for vaccinated people, but no way into it. Here susceptible people get vaccinated, and the more tests come back positive, the more want it:

> chance of being vaccinated today = vaccination rate × positive tests ÷ 100,000

The model follows that number with a delay of about a week, up to a limit of 0.5% of the susceptible people in a day. Recovered people are left out on purpose: in this model they would swap their protection for one that wears off faster. These are averages of four runs each:

| Vaccination rate | Vaccinated on day 100 | Infected in the first year |
| --- | --- | --- |
| 0 | 0% | 94,500 |
| 1 | 3.8% | 90,700 |
| 2 | 5.5% | 88,800 |
| **5** | **7.5%** | **86,300** |
| 10 | 9.1% | 84,400 |
| 20 | 10.5% | 82,300 |

The outbreak peaks after about eleven weeks, so most people are infected before their turn comes.

## Where the numbers come from

The numbers stand for **Covid-19 before Omicron** (the original strain to Delta), because deaths, hospital stays and fading protection were measured best then. The model starts with 100,000 people who have never met the virus. Nobody wears a mask or stays home, so the outbreak is faster and larger than the real one was. To see the effect of such measures, turn down **How easily it spreads**: at 0.6×, about 43,300 people are infected in the first year instead of 86,300.

| What | Number | Based on |
| --- | --- | --- |
| Spread | one person infects 2.5 others while nobody is immune | [CDC planning scenarios][cdc], best estimate |
| Spread without symptoms | 38% of the spread with symptoms | [Buitrago-Garcia 2022][bg], contacts of cases |
| From infection to infecting others | 4 days | 6 days until symptoms ([CDC][cdc]), less about 2 days in which people already infect others (our estimate) |
| Infecting others | 5 days | [Hakki 2022][hakki] |
| Infections without symptoms | 30% | [CDC][cdc]; studies range from 14 to 50% ([Buitrago-Garcia 2022][bg]) |
| Hospital | 5.1% of infections | 7.5 of 146.6 million in the US, [CDC burden estimates][burden] |
| Critical care | 25% of hospital patients | CDC's COVID-NET, March to December 2020 |
| Stay in the hospital | 6 days on average, 20 with critical care | medians of 3 to 5 and 10 to 14 days for adults ([CDC][cdc]) |
| Deaths | 0.63% of infections | 921,000 of 146.6 million in the US, [CDC burden estimates][burden] |
| Protection after an infection | 79% after 40 weeks: three years on average | [Lancet 2023][past] |
| Protection after a vaccination | 55% after 6 months, 46% after 9: eleven months on average | Delta, [Menegale 2023][waning] |
| Infections missed by a test | 85% while exposed, 20% later, 12% in the hospital | [Kucirka 2020][kucirka] and a [review of first tests][first] |
| False alarms | 0.1% | [UK infection survey][ons]: more than 99.9% of healthy people test negative |
| Tests | one infection in four is found | [CDC burden estimates][burden] |
| Vaccinations | 5 for each positive test, at most 0.5% of susceptible people a day | roughly the US in 2021, and [its peak of 3.4 million doses a day][peak] |

Some of these are weaker than others:

- **Critical care:** in the model, people only die after critical care, so 49% of these patients die there. In real intensive care it was [about 36%][icu]; the rest died elsewhere.
- **Severe cases** go straight from exposed to the hospital, as in version 2. The people they infect before that are counted there.
- **Protection** is all or nothing here, and it only covers infection. Real protection from severe disease lasts much longer. In reality, having been infected and vaccinated protects best; the model knows only one kind at a time, so it vaccinates only susceptible people.
- **How many tests** bring full testing is a guess, left as in version 2.
- **Omicron** was very different. To come closer, try a higher spread, about 0.36% a day for immunity wearing off, and 0.9% for the vaccine.

[cdc]: https://archive.cdc.gov/www_cdc_gov/coronavirus/2019-ncov/hcp/planning-scenarios.html
[burden]: https://archive.cdc.gov/www_cdc_gov/coronavirus/2019-ncov/cases-updates/burden.html
[bg]: https://doaj.org/article/b0c140b7a85d432c8a4fea9547bfb7db
[hakki]: https://www.imperial.ac.uk/news/239213/real-world-study-details-average-duration-infectiousness/
[past]: https://www.thelancet.com/article/S0140-6736(22)02465-5/fulltext
[waning]: https://dx.doi.org/10.1001/jamanetworkopen.2023.10650
[kucirka]: https://pubmed.ncbi.nlm.nih.gov/32422057/
[first]: https://pmc.ncbi.nlm.nih.gov/articles/PMC7728293
[ons]: https://www.ons.gov.uk/aboutus/transparencyandgovernance/freedomofinformationfoi/falsepositivityrateofthecovid19pcrtest
[peak]: https://www.cnbc.com/2021/04/29/covid-19-cases-deaths-vaccinations-daily-update.html
[icu]: https://bristol.ac.uk/news/2021/february/icu-covid.html

It is a [Markov chain](https://en.wikipedia.org/wiki/Markov_chain): where people go next depends only on where they are now, not on how they got there. It's a model for exploring, not a forecast of a real disease.

## Does it give the same numbers as the Unity version?

Yes. The network and its settings were taken from the published v2 app, and the C# engine was ported with its order of events and its single-precision arithmetic.

To check it, the v2 app ran in a browser while the numbers of every part were read from its memory. Given the same random draws, this version reproduces all of them exactly: three runs of 210 days, with 78,000 numbers each. One of those runs is part of the tests. With its own dice, every run is different, as in v2.

This version starts with numbers for Covid-19, and vaccinations are new. To run the model of v2, choose **Version 2** next to **Numbers** in the **Model** tab.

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
