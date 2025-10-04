import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  fantasyRaceSets,
  getSetByName,
  type GeneratorSet,
} from '@ironarachne/made-up-names';

const VERSION = '0.1.0';
const DEFAULT_RACE = 'human';
const DEFAULT_COUNT = 1;
const MAX_COUNT = 50;
const SUPPORTED_NAME_TYPES = [
  'male',
  'female',
  'family',
  'given',
  'region',
  'town',
  'culture',
] as const;

type NameType = (typeof SUPPORTED_NAME_TYPES)[number];
type NonGivenNameType = Exclude<NameType, 'given'>;
type GeneratorKey = 'male' | 'female' | 'family' | 'country' | 'town' | 'culture';

const generatorMap: Record<NonGivenNameType, GeneratorKey> = {
  male: 'male',
  female: 'female',
  family: 'family',
  region: 'country',
  town: 'town',
  culture: 'culture',
};

const raceSets = fantasyRaceSets();
const availableRaces = raceSets.map((set) => set.name).sort();

const server = new McpServer({
  name: 'namegen-mcp',
  version: VERSION,
  description:
    'Local MCP server for generating fantasy names by race and name category using the @ironarachne/made-up-names library.',
});

server.registerTool(
  'generate-names',
  {
    title: 'Generate fantasy names',
    description:
      'Generate random names for a chosen fantasy race. Provide the race (defaults to human), select a name type (male, female, family, given, region, town, culture), and choose how many names to return.',
    inputSchema: {
      race: z
        .string()
        .trim()
        .min(1, 'race must be a non-empty string')
        .default(DEFAULT_RACE),
      type: z.enum(SUPPORTED_NAME_TYPES),
      number: z
        .number()
        .int('number must be an integer')
        .min(1, 'number must be at least 1')
        .max(MAX_COUNT, `number must not exceed ${MAX_COUNT}`)
        .default(DEFAULT_COUNT),
    },
    outputSchema: {
      race: z.string(),
      type: z.enum(SUPPORTED_NAME_TYPES),
      count: z.number().int(),
      names: z.array(z.string()),
    },
    annotations: {
      examples: [
        {
          input: { race: 'elf', type: 'female', number: 3 },
          output: {
            name: 'generate-names',
            description: 'Example result for three female elf names',
          },
        },
      ],
    },
  },
  async ({ race = DEFAULT_RACE, type, number = DEFAULT_COUNT }) => {
    const normalizedRace = race.trim().toLowerCase() || DEFAULT_RACE;

    let generatorSet: GeneratorSet;
    try {
      generatorSet = getSetByName(normalizedRace, raceSets);
    } catch (error) {
      const message = `Unknown race "${race}". Available races: ${availableRaces.join(', ')}`;
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: message,
          },
        ],
      };
    }

    const count = number ?? DEFAULT_COUNT;

    let names: string[];
    try {
      names = generateNames(generatorSet, type, count);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to generate names.';
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: message,
          },
        ],
      };
    }

    const payload = {
      race: generatorSet.name,
      type,
      count,
      names,
    };

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(payload, null, 2),
        },
      ],
      structuredContent: payload,
    };
  },
);

server.registerResource(
  'available-races',
  'namegen://races',
  {
    title: 'Supported races',
    description: 'List of race identifiers accepted by the generate-names tool.',
    mimeType: 'application/json',
  },
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        text: JSON.stringify({ races: availableRaces }, null, 2),
      },
    ],
  }),
);

server.registerResource(
  'supported-name-types',
  'namegen://name-types',
  {
    title: 'Supported name types',
    description: 'List of name type values accepted by the generate-names tool.',
    mimeType: 'application/json',
  },
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        text: JSON.stringify({ types: SUPPORTED_NAME_TYPES }, null, 2),
      },
    ],
  }),
);

const transport = new StdioServerTransport();

await server.connect(transport);

function generateNames(set: GeneratorSet, type: NameType, count: number): string[] {
  if (count < 1 || count > MAX_COUNT) {
    throw new Error(`number must be between 1 and ${MAX_COUNT}`);
  }

  if (type === 'given') {
    return buildGivenNames(set, count);
  }

  const property = generatorMap[type];
  const generator = set[property];

  if (!generator || typeof generator.generate !== 'function') {
    throw new Error(
      `The ${set.name} generator set does not support the "${type}" name type.`,
    );
  }

  return generator.generate(count);
}

function buildGivenNames(set: GeneratorSet, count: number): string[] {
  if (!set.male || !set.female) {
    throw new Error(
      `The ${set.name} generator set does not provide both male and female given names.`,
    );
  }

  const femaleCount = Math.floor(count / 2);
  const maleCount = count - femaleCount;
  const names = [
    ...set.female.generate(femaleCount),
    ...set.male.generate(maleCount),
  ];

  return shuffle(names);
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
