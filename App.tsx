
import React, { useState, useCallback, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Chatbot from './components/Chatbot';
import { GameState, ImageSize, Character, AdventureResponse } from './types';
import { getNarrative, generateImage, generateSpeech } from './services/gemini';
import { ART_STYLE_PRESET } from './constants';
import { playRawAudio, stopAudio, playSFX, startAmbient, updateAmbient, toggleMute } from './audioUtils';

const RANDOM_PREMISES = [
  "Ви — детектив у неоновому Києві 2099 року.",
  "Ви — останній маг у світі, де магія заборонена.",
  "Ви прокидаєтеся на закинутій космічній станції.",
  "Ви — пірат на летючому кораблі.",
  "Ви потрапили у світ, де сни стають реальністю."
];

const MALE_POOL = ['Charon', 'Fenrir'];
const FEMALE_POOL = ['Kore', 'Zephyr'];
const NEUTRAL_POOL = ['Charon', 'Fenrir', 'Kore', 'Zephyr'];

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>({
    sceneDescription: "Виберіть свій шлях...",
    choices: [],
    inventory: [],
    itemImages: {},
    currentQuest: "Початок подорожі",
    imagePrompt: "",
    history: [],
    activeCharacters: [],
    characterVoices: {},
    prefetchedScenes: {},
  });
  const [gameStarted, setGameStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isAutoPlay, setIsAutoPlay] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [customAction, setCustomAction] = useState("");
  const [startInput, setStartInput] = useState("");

  const prefetchingRef = useRef<Set<string>>(new Set());
  const currentTurnId = useRef(0);

  const normalizeName = (name: string) => name.trim().toLowerCase();

  const getOrAssignVoice = (name: string, gender: string, currentVoices: Record<string, string>) => {
    const key = normalizeName(name);
    if (currentVoices[key]) return currentVoices[key];
    
    let pool = NEUTRAL_POOL;
    if (gender === 'male') pool = MALE_POOL;
    if (gender === 'female') pool = FEMALE_POOL;

    const usedInPool = Object.values(currentVoices).filter(v => pool.includes(v));
    const available = pool.filter(v => !usedInPool.includes(v));
    
    const voice = available.length > 0 
      ? available[Math.floor(Math.random() * available.length)] 
      : pool[Math.floor(Math.random() * pool.length)];
    
    return voice;
  };

  const prefetchOptions = useCallback(async (choices: string[], history: any[]) => {
    for (const choice of choices) {
      if (gameState.prefetchedScenes[choice] || prefetchingRef.current.has(choice)) continue;
      
      prefetchingRef.current.add(choice);
      try {
        const result = await getNarrative(choice, history);
        setGameState(prev => ({
          ...prev,
          prefetchedScenes: { ...prev.prefetchedScenes, [choice]: result }
        }));
      } catch (e) {
        console.error("Prefetch failed:", choice);
      } finally {
        prefetchingRef.current.delete(choice);
      }
    }
  }, [gameState.prefetchedScenes]);

  const handleNextTurn = useCallback(async (action: string) => {
    const turnId = ++currentTurnId.current;
    const isPrefetched = gameState.prefetchedScenes[action];
    
    setLoading(!isPrefetched);
    setImageLoading(true);
    setGameStarted(true);
    setIsSidebarOpen(false);
    
    // Зупиняємо попереднє аудіо та скидаємо стан
    stopAudio();
    setIsAudioPlaying(false);
    
    playSFX('click');
    startAmbient();

    try {
      let narrativeResponse: AdventureResponse;
      if (isPrefetched) {
        narrativeResponse = isPrefetched;
      } else {
        narrativeResponse = await getNarrative(action, gameState.history);
      }

      if (turnId !== currentTurnId.current) return;

      updateAmbient(narrativeResponse.sceneDescription);
      
      const newHistory = [
        ...gameState.history,
        { role: 'user' as const, parts: [{ text: action }] },
        { role: 'model' as const, parts: [{ text: JSON.stringify(narrativeResponse) }] }
      ];

      const updatedVoices = { ...gameState.characterVoices };
      const voiceMappingForTTS: Record<string, string> = {};
      
      narrativeResponse.characters.forEach(c => {
        const key = normalizeName(c.name);
        if (!updatedVoices[key]) {
          updatedVoices[key] = getOrAssignVoice(c.name, c.gender, updatedVoices);
        }
        voiceMappingForTTS[c.name] = updatedVoices[key];
      });

      setGameState(prev => ({
        ...prev,
        sceneDescription: narrativeResponse.sceneDescription,
        choices: narrativeResponse.choices,
        inventory: narrativeResponse.updatedInventory,
        currentQuest: narrativeResponse.updatedQuest,
        history: newHistory,
        characterVoices: updatedVoices,
        activeCharacters: narrativeResponse.characters.map(c => ({ ...c })),
        prefetchedScenes: {}, 
      }));
      setLoading(false);

      if (!isMuted) {
        // Миттєво блокуємо авто-вибір, поки йде генерація та відтворення озвучки
        setIsAudioPlaying(true);
        generateSpeech(narrativeResponse.sceneDescription, narrativeResponse.characters, voiceMappingForTTS)
          .then(async audioData => {
            if (audioData && turnId === currentTurnId.current) {
              await playRawAudio(audioData);
            }
          })
          .catch(e => console.error("Speech generation/playback failed", e))
          .finally(() => {
            // Скидаємо стан тільки якщо це все ще актуальний хід
            if (turnId === currentTurnId.current) {
              setIsAudioPlaying(false);
            }
          });
      }

      prefetchOptions(narrativeResponse.choices, newHistory);

      const backgroundPrompt = narrativeResponse.imagePrompt || narrativeResponse.sceneDescription.substring(0, 100);
      const sceneImageUrlPromise = generateImage(`${ART_STYLE_PRESET} Atmosphere: ${backgroundPrompt}`, ImageSize.K1);
      
      const characterPromises = (narrativeResponse.characters || []).map(async (char) => {
        const charPrompt = `Detailed character portrait of ${char.name}, ${char.appearancePrompt}. Digital painting, high fantasy art style, sharp focus.`;
        const portraitUrl = await generateImage(charPrompt, ImageSize.K1);
        return { ...char, portraitUrl: portraitUrl || undefined } as Character;
      });

      const newItemPromises: Record<string, Promise<string | null>> = {};
      narrativeResponse.updatedInventory.forEach(item => {
        if (!gameState.itemImages[item]) {
          newItemPromises[item] = generateImage(`Game item icon, ${item}, isolated on black background, high resolution game asset.`, ImageSize.K1);
        }
      });

      const [sceneImageUrl, updatedCharsWithPortraits, newItemsResults] = await Promise.all([
        sceneImageUrlPromise,
        Promise.all(characterPromises),
        Promise.all(Object.entries(newItemPromises).map(async ([name, p]) => [name, await p]))
      ]);

      if (turnId !== currentTurnId.current) return;

      const finalItemImages = { ...gameState.itemImages };
      (newItemsResults as [string, string | null][]).forEach(([n, url]) => { if (url) finalItemImages[n] = url; });

      setGameState(prev => ({
        ...prev,
        currentImage: sceneImageUrl || prev.currentImage,
        activeCharacters: updatedCharsWithPortraits,
        itemImages: finalItemImages,
      }));
      setImageLoading(false);

    } catch (error: any) {
      console.error("Game Error:", error);
      setLoading(false);
      setImageLoading(false);
      setIsAudioPlaying(false);
    }
  }, [gameState.history, gameState.itemImages, gameState.characterVoices, gameState.prefetchedScenes, isMuted, prefetchOptions]);

  // Logic for Auto-Play: Waits for loading AND audio playing to finish
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const isReadyForNextTurn = !loading && !imageLoading && !isAudioPlaying && gameStarted;
    
    if (isAutoPlay && isReadyForNextTurn && gameState.choices.length > 0) {
      // Пауза після завершення всього (3 секунди)
      timer = setTimeout(() => {
        const randomIndex = Math.floor(Math.random() * gameState.choices.length);
        handleNextTurn(gameState.choices[randomIndex]);
      }, 3000);
    }
    return () => clearTimeout(timer);
  }, [isAutoPlay, loading, imageLoading, isAudioPlaying, gameState.choices, handleNextTurn, gameStarted]);

  const handleStartCustom = () => { if (startInput.trim()) handleNextTurn(startInput); };
  
  const handleMuteToggle = () => {
    const newMute = !isMuted;
    setIsMuted(newMute);
    toggleMute(newMute);
    if (!newMute) startAmbient(); 
  };

  const handleAutoPlayToggle = () => {
    setIsAutoPlay(!isAutoPlay);
    playSFX('hover');
  };

  if (!gameStarted) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-950 p-6 text-center overflow-y-auto">
        <div className="max-w-2xl w-full space-y-12 animate-fade-in my-10">
          <div className="space-y-4">
            <h1 className="text-6xl md:text-8xl font-black text-white tracking-tighter bg-clip-text text-transparent bg-gradient-to-br from-amber-400 via-rose-500 to-purple-600">
              ТКАЧ ЕПОХ
            </h1>
            <p className="text-slate-400 text-base md:text-xl font-light tracking-widest uppercase">Нейронний гобелен вашої долі</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <button 
              onClick={() => handleNextTurn(RANDOM_PREMISES[Math.floor(Math.random() * RANDOM_PREMISES.length)])} 
              className="group relative bg-slate-900/50 backdrop-blur border border-slate-700/50 p-10 rounded-[2.5rem] hover:border-amber-500/50 transition-all hover:scale-[1.05] overflow-hidden shadow-2xl text-center"
            >
              <div className="absolute inset-0 bg-amber-500/5 opacity-0 group-hover:opacity-100 transition-opacity" />
              <h3 className="text-2xl font-black text-white mb-3">Випадкова Нитка</h3>
              <p className="text-slate-500 text-sm leading-relaxed">Всесвіт сам обере, де почнеться ваша легенда.</p>
            </button>
            <div className="bg-slate-900/50 backdrop-blur border border-slate-700/50 p-8 rounded-[2.5rem] flex flex-col gap-5 shadow-2xl">
              <h3 className="text-2xl font-black text-white">Власний Задум</h3>
              <textarea 
                value={startInput} 
                onChange={(e) => setStartInput(e.target.value)} 
                placeholder="Я — самотній мечник, що шукає зникле королівство..." 
                className="flex-1 bg-slate-950/50 border border-slate-800 rounded-2xl p-4 text-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 resize-none min-h-[120px]" 
              />
              <button onClick={handleStartCustom} disabled={!startInput.trim()} className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white font-black py-4 rounded-2xl transition-all shadow-xl shadow-rose-900/20 active:scale-95">РОЗПОЧАТИ</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-950 overflow-hidden font-sans select-none text-slate-200">
      <Sidebar 
        inventory={gameState.inventory} 
        itemImages={gameState.itemImages} 
        quest={gameState.currentQuest} 
        isOpen={isSidebarOpen} 
        onClose={() => setIsSidebarOpen(false)} 
      />
      
      <main className="flex-1 flex flex-col relative overflow-hidden bg-[radial-gradient(circle_at_50%_0%,_rgba(30,41,59,0.5)_0%,_rgba(15,23,42,1)_100%)]">
        <div className="absolute top-0 left-0 right-0 z-40 p-6 flex justify-between items-center pointer-events-none">
          <button onClick={() => setIsSidebarOpen(true)} className="p-4 bg-slate-900/60 backdrop-blur-xl rounded-2xl border border-slate-700/50 pointer-events-auto hover:bg-slate-800 transition-colors shadow-2xl">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16m-7 6h7" />
            </svg>
          </button>
          
          <div className="flex gap-2 pointer-events-auto">
            {/* AutoPlay Toggle */}
            <button 
              onClick={handleAutoPlayToggle} 
              className={`p-4 backdrop-blur-xl rounded-2xl border transition-all shadow-2xl flex items-center gap-2 ${isAutoPlay ? 'bg-rose-600/20 border-rose-500/50 text-rose-400' : 'bg-slate-900/60 border-slate-700/50 text-slate-400 hover:bg-slate-800'}`}
              title={isAutoPlay ? "Вимкнути Авто-вибір" : "Увімкнути Авто-вибір"}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 ${isAutoPlay ? 'animate-pulse' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span className="hidden md:inline text-[10px] font-black uppercase tracking-widest">{isAutoPlay ? "Auto ON" : "Auto OFF"}</span>
            </button>

            {/* Mute Toggle */}
            <button onClick={handleMuteToggle} className="p-4 bg-slate-900/60 backdrop-blur-xl rounded-2xl border border-slate-700/50 hover:bg-slate-800 transition-colors shadow-2xl">
              {isMuted ? (
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <div className="h-[45%] md:h-[50%] relative shrink-0 group">
          {imageLoading && (
            <div className="absolute inset-0 z-20 bg-slate-950/60 backdrop-blur-md flex items-center justify-center">
              <div className="flex flex-col items-center">
                <div className="relative w-20 h-20">
                  <div className="absolute inset-0 rounded-full border-[3px] border-amber-500/10" />
                  <div className="absolute inset-0 rounded-full border-t-[3px] border-amber-500 animate-spin" />
                </div>
                <p className="mt-6 text-amber-500/80 font-black text-[10px] uppercase tracking-[0.5em] animate-pulse">Ткання Світу</p>
              </div>
            </div>
          )}
          
          {gameState.currentImage && (
            <img src={gameState.currentImage} className="w-full h-full object-cover transition-opacity duration-1000 animate-fade-in" alt="Scene" />
          )}

          <div className="absolute inset-0 pointer-events-none flex justify-between items-end px-6 md:px-20 pb-10 overflow-hidden">
            {gameState.activeCharacters.map((char, idx) => (
              <div key={idx} className={`flex flex-col items-center transition-all duration-1000 transform ${loading ? 'opacity-0 translate-y-20' : 'opacity-100 translate-y-0'} ${char.side === 'left' ? 'order-first' : 'order-last'}`}>
                {char.portraitUrl && (
                  <div className="relative">
                    <div className="absolute inset-0 bg-amber-500/10 blur-[80px] rounded-full animate-pulse" />
                    <img 
                      src={char.portraitUrl} 
                      alt={char.name} 
                      className={`w-36 h-36 md:w-72 md:h-72 object-cover rounded-[3rem] border-2 border-slate-700/50 shadow-2xl relative z-10 transition-transform hover:scale-105 ${char.side === 'right' ? 'scale-x-[-1]' : ''}`} 
                    />
                  </div>
                )}
                <div className="mt-4 bg-slate-900/80 backdrop-blur-2xl px-6 py-2 rounded-full border border-slate-700/50 z-10 shadow-2xl">
                  <span className="text-amber-400 font-black text-xs uppercase tracking-tighter">{char.name}</span>
                </div>
              </div>
            ))}
          </div>
          
          <div className="absolute bottom-0 left-0 right-0 h-48 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent" />
        </div>

        <div className="flex-1 p-6 md:p-12 overflow-y-auto custom-scrollbar">
          <div className="max-w-4xl mx-auto w-full space-y-8 pb-12">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {gameState.activeCharacters.map((char, idx) => char.currentLine && (
                <div key={idx} className={`bg-slate-900/40 backdrop-blur-xl border-l-4 p-5 rounded-r-3xl shadow-2xl animate-fade-in ${char.side === 'left' ? 'border-amber-500/50' : 'border-rose-500/50'}`}>
                  <p className="text-[10px] font-black text-slate-500 uppercase mb-2 tracking-widest">{char.name}</p>
                  <p className="text-slate-200 italic leading-relaxed">"{char.currentLine}"</p>
                </div>
              ))}
            </div>

            <div className={`prose prose-invert max-w-none transition-all duration-700 ${loading ? 'opacity-20 blur-sm' : 'opacity-100'}`}>
              <p className="text-xl md:text-2xl leading-[1.6] text-slate-300 font-light drop-shadow-sm">
                {gameState.sceneDescription}
              </p>
            </div>

            {(isAutoPlay || isAudioPlaying) && !loading && !imageLoading && (
              <div className="flex items-center gap-3 text-rose-500/60 animate-fade-in">
                <div className="flex gap-1">
                   <div className="w-1 h-1 bg-current rounded-full animate-bounce" />
                   <div className="w-1 h-1 bg-current rounded-full animate-bounce delay-75" />
                   <div className="w-1 h-1 bg-current rounded-full animate-bounce delay-150" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.3em]">
                  {isAudioPlaying ? "Слухаємо історію..." : "Авто-вибір активний..."}
                </span>
              </div>
            )}

            {!loading && (
              <div className="space-y-8 animate-fade-in">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {gameState.choices.map((choice, idx) => (
                    <button 
                      key={idx} 
                      onClick={() => handleNextTurn(choice)} 
                      className="text-left bg-slate-900/30 hover:bg-slate-800/50 border border-slate-800/50 hover:border-amber-500/30 p-6 rounded-3xl transition-all hover:scale-[1.02] active:scale-95 group relative overflow-hidden"
                    >
                      <div className="absolute top-0 left-0 w-1 h-full bg-amber-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                      <span className="text-slate-300 group-hover:text-white transition-colors">{choice}</span>
                      {gameState.prefetchedScenes[choice] && (
                        <div className="absolute top-2 right-4 flex items-center gap-1">
                          <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                          <span className="text-[8px] text-emerald-500 uppercase font-black tracking-widest">Ready</span>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                
                <div className="relative pt-6">
                  <div className="flex items-center gap-6 mb-6">
                    <div className="h-px bg-slate-800/50 flex-1" />
                    <span className="text-slate-600 text-[10px] uppercase tracking-[0.6em] font-black">Ваша Воля</span>
                    <div className="h-px bg-slate-800/50 flex-1" />
                  </div>
                  <div className="flex flex-col md:flex-row gap-4">
                    <input 
                      type="text" 
                      value={customAction} 
                      onChange={(e) => setCustomAction(e.target.value)} 
                      onKeyDown={(e) => e.key === 'Enter' && handleNextTurn(customAction)} 
                      placeholder="Що ви зробите далі?.." 
                      className="flex-1 bg-slate-900/50 border border-slate-800/50 rounded-3xl px-8 py-5 text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 shadow-inner" 
                    />
                    <button 
                      onClick={() => handleNextTurn(customAction)} 
                      disabled={!customAction.trim()} 
                      className="bg-amber-600 hover:bg-amber-500 disabled:bg-slate-900 disabled:text-slate-700 px-12 py-5 rounded-3xl font-black text-xs uppercase tracking-widest transition-all shadow-2xl active:scale-95"
                    >
                      ДІЯТИ
                    </button>
                  </div>
                </div>
              </div>
            )}
            
            {loading && (
              <div className="py-20 flex flex-col items-center justify-center space-y-6">
                <div className="flex gap-3">
                  <div className="w-3 h-3 bg-amber-500/30 rounded-full animate-bounce" />
                  <div className="w-3 h-3 bg-amber-500/60 rounded-full animate-bounce delay-100" />
                  <div className="w-3 h-3 bg-amber-500 rounded-full animate-bounce delay-200" />
                </div>
                <p className="text-slate-600 text-[10px] uppercase tracking-[0.8em] font-black">Плекання долі</p>
              </div>
            )}
          </div>
        </div>
      </main>
      
      <Chatbot />
    </div>
  );
};

export default App;
