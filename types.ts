
export enum ImageSize {
  K1 = '1K',
  K2 = '2K',
  K4 = '4K'
}

export interface Character {
  name: string;
  appearancePrompt: string;
  side: 'left' | 'right';
  gender: 'male' | 'female' | 'non-binary';
  currentLine?: string;
  portraitUrl?: string;
  voiceName?: string;
}

export interface GameState {
  sceneDescription: string;
  choices: string[];
  inventory: string[];
  itemImages: Record<string, string>;
  currentQuest: string;
  imagePrompt: string;
  currentImage?: string;
  activeCharacters: Character[];
  history: { role: 'user' | 'model'; parts: { text: string }[] }[];
  characterVoices: Record<string, string>;
  prefetchedScenes: Record<string, AdventureResponse>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdventureResponse {
  sceneDescription: string;
  choices: string[];
  updatedInventory: string[];
  updatedQuest: string;
  imagePrompt: string;
  characters: {
    name: string;
    appearancePrompt: string;
    side: 'left' | 'right';
    gender: 'male' | 'female' | 'non-binary';
    currentLine: string;
  }[];
}
