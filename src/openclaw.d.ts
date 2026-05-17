declare module 'openclaw/plugin-sdk/plugin-entry' {
  export interface OpenClawPluginApi {
    id: string;
    pluginConfig: Record<string, unknown>;
    registerTool(
      tool: {
        name: string;
        description: string;
        parameters: object;
        execute(
          id: string,
          params: Record<string, unknown>
        ): Promise<{ content: Array<{ type: string; text: string }> }>;
      },
      opts?: { optional?: boolean }
    ): void;
  }

  export interface PluginEntry {
    id: string;
    name: string;
    description: string;
    register(api: OpenClawPluginApi): void;
  }

  export function definePluginEntry(entry: PluginEntry): PluginEntry;
}
