// What the engine is told to expect, so it writes names and jargon properly instead of the closest ordinary word.
/** Words this team says often. Add yours. */
export const TEAM_WORDS = ['useCord', 'Slack', 'Discord', 'GitHub', 'Notion', 'pull request', 'merge', 'deploy', 'commit', 'issue', 'frontend', 'backend']

export interface Context { chat: string; people: string[] }
export const contextText = ({ chat, people }: Context) => ({ title: chat, description: [...people, ...TEAM_WORDS].join(', ') })
