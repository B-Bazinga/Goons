import signin from './signin.json'

/** The AI providers Goons knows by name. Everything but Anthropic is spoken to in the chat form OpenAI made common. */
export interface Maker { id: string; name: string; url: string; about: string; /** where a key is made */ keys?: string; /** runs on this computer, no key */ local?: boolean; /** can search the web by itself */ search?: boolean; /** the model to start with, when it is offered */ first?: RegExp }
export const MAKERS: Maker[] = [
  { id: 'anthropic', name: 'Anthropic', url: 'https://api.anthropic.com', about: 'Claude models, paid by use', keys: 'https://platform.claude.com/settings/keys', search: true, first: /^claude-opus-5-6$/ },
  { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1', about: 'GPT models, paid by use', keys: 'https://platform.openai.com/api-keys', first: /^gpt-5(\.\d+)?$/ },
  { id: 'gemini', name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', about: 'Gemini models, with a free part', keys: 'https://aistudio.google.com/apikey', first: /gemini-.*(pro|flash)/ },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', about: 'Hundreds of models, one sign-in', keys: 'https://openrouter.ai/settings/keys', first: /^anthropic\/claude-opus-5\.6$|^anthropic\/claude-sonnet/ },
  { id: 'groq', name: 'Groq', url: 'https://api.groq.com/openai/v1', about: 'Open models, very fast', keys: 'https://console.groq.com/keys', first: /gpt-oss-120b/ },
  { id: 'mistral', name: 'Mistral', url: 'https://api.mistral.ai/v1', about: 'Models from Europe', keys: 'https://console.mistral.ai/api-keys', first: /^mistral-(large|medium)-latest$/ },
  { id: 'deepseek', name: 'DeepSeek', url: 'https://api.deepseek.com/v1', about: 'Strong models at a low price', keys: 'https://platform.deepseek.com/api_keys', first: /chat|v\d/ },
  { id: 'xai', name: 'xAI', url: 'https://api.x.ai/v1', about: 'Grok models', keys: 'https://console.x.ai', first: /^grok-\d/ },
  { id: 'ollama', name: 'Ollama', url: 'http://127.0.0.1:11434/v1', about: 'Models on this computer, free and private', local: true },
  { id: 'lmstudio', name: 'LM Studio', url: 'http://127.0.0.1:1234/v1', about: 'Models on this computer, free and private', local: true },
  { id: 'custom', name: 'Another address', url: '', about: 'Any service that speaks the OpenAI form' },
]
export const makerOf = (id?: string) => MAKERS.find((m) => m.id === id)
/** apps with their own official MCP server: sign in on their page, or nothing to sign in to */
export interface Known { slug: string; name: string; url: string; about: string; open?: boolean; /** actions that only look things up, though the app does not say so */ looks?: string[] }
export const APPS: Known[] = [
  { slug: 'exa', name: 'Exa web search', url: 'https://mcp.exa.ai/mcp', about: 'Search the web, also for AI without its own search', open: true },
  { slug: 'context7', name: 'Context7', url: 'https://mcp.context7.com/mcp', about: 'Current manuals for programming libraries', open: true },
  { slug: 'deepwiki', name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', about: 'Questions about any public GitHub project', open: true, looks: ['ask_wiki_question', 'read_wiki_contents', 'read_wiki_structure'] },
  { slug: 'notion', name: 'Notion', url: 'https://mcp.notion.com/mcp', about: 'Pages and databases' },
  { slug: 'linear', name: 'Linear', url: 'https://mcp.linear.app/mcp', about: 'Issues and projects' },
  { slug: 'sentry', name: 'Sentry', url: 'https://mcp.sentry.dev/mcp', about: 'Errors in your apps' },
  { slug: 'atlassian', name: 'Jira and Confluence', url: 'https://mcp.atlassian.com/v1/mcp', about: 'Issues and pages' },
  { slug: 'stripe', name: 'Stripe', url: 'https://mcp.stripe.com', about: 'Payments and customers' },
  { slug: 'supabase', name: 'Supabase', url: 'https://mcp.supabase.com/mcp', about: 'Databases and projects' },
  { slug: 'canva', name: 'Canva', url: 'https://mcp.canva.com/mcp', about: 'Find and make designs' },
  { slug: 'airtable', name: 'Airtable', url: 'https://mcp.airtable.com/mcp', about: 'Tables and records' },
  { slug: 'dropbox', name: 'Dropbox', url: 'https://mcp.dropbox.com/mcp', about: 'Your files' },
  { slug: 'monday', name: 'monday.com', url: 'https://mcp.monday.com/mcp', about: 'Boards and items' },
  { slug: 'clickup', name: 'ClickUp', url: 'https://mcp.clickup.com/mcp', about: 'Tasks and docs' },
  { slug: 'granola', name: 'Granola', url: 'https://mcp.granola.ai/mcp', about: 'Notes from your meetings' },
  { slug: 'intercom', name: 'Intercom', url: 'https://mcp.intercom.com/mcp', about: 'Talks with customers' },
  { slug: 'vercel', name: 'Vercel', url: 'https://mcp.vercel.com', about: 'Sites and deployments' },
  { slug: 'huggingface', name: 'Hugging Face', url: 'https://huggingface.co/mcp', about: 'Models, data sets and papers', open: true },
]
/** apps that connect by signing in, through Composio. scripts/catalog.ts makes the list */
export interface SignIn { slug: string; name: string; about: string; kind: string; tools: number }
export const SIGNIN = signin as SignIn[]
