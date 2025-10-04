import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function main() {
  const client = new Client(
    {
      name: 'namegen-mcp-smoke-test',
      version: '0.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  const transport = new StdioClientTransport({
    command: 'node',
    args: ['dist/server.js'],
    stderr: 'inherit',
  });

  await client.connect(transport);

  const tools = await client.listTools({});
  if (!tools.tools.find((tool) => tool.name === 'generate-names')) {
    throw new Error('generate-names tool was not registered');
  }

  const result = await client.callTool({
    name: 'generate-names',
    arguments: {
      race: 'elf',
      type: 'female',
      number: 2,
    },
  });

  if (!result.structuredContent || !Array.isArray(result.structuredContent.names)) {
    throw new Error('Tool call did not return structured content with names');
  }

  const names = result.structuredContent.names as unknown[];
  if (names.length !== 2) {
    throw new Error(`Expected 2 names but received ${names.length}`);
  }

  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
