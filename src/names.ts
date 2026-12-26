// Names that people can read, made from the labels of the Unity scene ("SympFalseNeg TestResults") and from what each
// part does.
import type { Kind } from './model';

interface Group {
  /** "asymptomatic people" */
  people: string;
  /** in front of another word: "asymptomatic spread" */
  word: string;
}
const group = (word: string, people = `${word} people`): Group => ({ word, people });
const GROUPS: [RegExp, Group][] = [
  [/^Susc/, group('susceptible')],
  [/^Exp/, group('exposed')],
  [/^Asymp/, group('asymptomatic')],
  [/^Symp/, group('symptomatic')],
  [/^Hosp/, group('hospital', 'hospitalized people')],
  [/^Crit/, group('critical', 'critical cases')],
  [/^Recov/, group('recovered')],
  [/^Dec/, group('deceased')],
  [/^Vacc/, group('vaccinated')],
];

/** Parts that are one of a kind, by kind and label. */
const SPECIAL: Record<string, string> = {
  'splitter Vaccinated Conversion': 'Vaccine wears off',
  'splitter Recovered Conversion': 'Immunity wears off',
  'splitter Exposed Conversion': 'Incubation ends',
  'splitter Exposed InfectionType': 'Severe or mild',
  'splitter Exposed SymptomaticType': 'Symptoms or none',
  'splitter Exposed CriticalCase': 'Critical or hospital',
  'splitter CriticalCase Conversion': 'Critical care ends',
  'splitter CriticalCase Deceased': 'Death or recovery',
  'node Infected Aggregate': 'All infectious people',
  'sensor Infected AggregateNodes': 'Count of all infectious people',
  'node NotSusceptible Aggregate': 'Everyone not susceptible',
  'sink Total Population': 'Everyone',
  'sink Susc Availability': 'Susceptible share',
  'dual SusceptiblePopulationToTotalPopulation Proportion': 'Susceptible ÷ everyone',
  'sink Pos TotalTests': 'All true positives',
  'sink FalsePos TotalTests': 'All false positives',
  'sink FalseNeg TotalTests': 'All false negatives',
  'sink PosWithFalsePos TotalTests': 'All positive tests',
  'node Day Simulation': 'Day counter',
  'source Step Length': 'Days per step',
  'source Asymp InfectiousPeriod': 'Asymptomatic infectious period',
  'dual StepLengthToAsympInfectiousPeriod Proportion': 'Step ÷ infectious period',
  'source Vaccination Rate': 'Vaccination rate',
  'dual VaccinationRateToPositiveTests Product': 'Vaccination rate × positive tests',
  'sink AsympRecov ConvRate': 'Asymptomatic recovery rate',
};

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** @param tests the group whose testing an adjuster sets (several adjusters share one label) */
export function readable(kind: Kind, label: string, tests?: string): string {
  const special = SPECIAL[`${kind} ${label}`];
  if (special) return special;
  const of = (text: string) => GROUPS.find(([start]) => start.test(text))?.[1];
  const g = of(label);
  if (!g) return label;
  const [first = '', last = ''] = label.split(' ');
  const count = kind === 'sensor' ? 'Count of ' : '';
  switch (last) {
    case 'Population':
      return capital(count + g.people);
    case 'Conversion':
      return capital(`${g.word} recovery`);
    case 'TestRate':
      return capital(`${g.word} testing`);
    case 'TestingRate':
      return capital(`${of(tests ?? label)!.word} testing rate`);
    case 'TestResults': {
      const what = /FalseNeg$/.test(first) ? 'false negatives' : /FalsePos$/.test(first) ? 'false positives' : /Pos$/.test(first) ? 'positives' : 'test results';
      return capital(`${count}${g.word} ${what}`);
    }
    case 'VaccinationRate':
      return capital(`${g.word} vaccination rate today`);
    case 'Vaccination':
      return capital(`${g.word} vaccination`);
    case 'Vaccinations':
      return capital(`vaccinated ${g.word} people`);
    case 'Transmission':
      return capital(`${g.word} spread`);
    case 'Transmissions':
      return capital(`infected by ${g.people}`);
    case 'Product':
      return capital(`${g.word} rate × susceptible share`);
    case 'TransmissionRate':
      return capital(kind === 'adjuster' ? `${g.word} spread rate today` : `${g.word} spread rate`);
  }
  return label;
}
