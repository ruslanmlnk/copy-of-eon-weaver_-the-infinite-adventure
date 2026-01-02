
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { AdventureResponse, ImageSize, Character } from "../types";
import { SYSTEM_INSTRUCTION } from "../constants";

export const getNarrative = async (
  prompt: string, 
  history: any[] = []
): Promise<AdventureResponse> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [
      { role: 'user', parts: [{ text: prompt }] },
      ...history
    ],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sceneDescription: { type: Type.STRING },
          choices: { type: Type.ARRAY, items: { type: Type.STRING } },
          updatedInventory: { type: Type.ARRAY, items: { type: Type.STRING } },
          updatedQuest: { type: Type.STRING },
          imagePrompt: { type: Type.STRING },
          characters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                appearancePrompt: { type: Type.STRING },
                gender: { type: Type.STRING, enum: ["male", "female", "non-binary"] },
                side: { type: Type.STRING, enum: ["left", "right"] },
                currentLine: { type: Type.STRING }
              },
              required: ["name", "appearancePrompt", "gender", "side", "currentLine"]
            }
          }
        },
        required: ["sceneDescription", "choices", "updatedInventory", "updatedQuest", "imagePrompt", "characters"],
      },
    },
  });

  return JSON.parse(response.text || "{}");
};

export const generateImage = async (
  prompt: string, 
  size: ImageSize = ImageSize.K1
): Promise<string | null> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const isPro = size === ImageSize.K2 || size === ImageSize.K4;
  const model = isPro ? 'gemini-3-pro-image-preview' : 'gemini-2.5-flash-image';

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: "16:9", ...(isPro ? { imageSize: size } : {}) } },
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) return `data:image/png;base64,${part.inlineData.data}`;
    }
  } catch (e) {
    console.error("Image gen failed:", e);
  }
  return null;
};

export const generateSpeech = async (
  sceneText: string, 
  characters: Character[],
  voiceMapping: Record<string, string>
): Promise<string | null> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  let ttsPrompt = `Narrator: ${sceneText}\n`;
  
  const speakerConfigs: any[] = [{ 
    speaker: 'Narrator', 
    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } 
  }];
  
  characters.forEach((char) => {
    if (char.currentLine) {
      ttsPrompt += `${char.name}: ${char.currentLine}\n`;
      const assignedVoice = voiceMapping[char.name] || 'Zephyr';
      speakerConfigs.push({
        speaker: char.name,
        voiceConfig: { 
          prebuiltVoiceConfig: { 
            voiceName: assignedVoice
          } 
        }
      });
    }
  });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: ttsPrompt }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: speakerConfigs
          }
        }
      },
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    return audioData || null;
  } catch (e) {
    console.error("TTS API error:", e);
    return null;
  }
};

export const chatWithGemini = async (message: string): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: [{ role: 'user', parts: [{ text: message }] }],
    config: {
      systemInstruction: "Ви — супутник Арханос. Допомагайте гравцеві лаконічно та українською.",
    }
  });
  return response.text || "Помилка зв'язку.";
};
