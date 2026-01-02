
import React from 'react';

interface SidebarProps {
  inventory: string[];
  itemImages: Record<string, string>;
  quest: string;
  isOpen: boolean;
  onClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ inventory, itemImages, quest, isOpen, onClose }) => {
  return (
    <>
      {/* Overlay для мобільних */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <div className={`
        fixed lg:static top-0 left-0 h-full w-80 bg-slate-950/95 lg:bg-slate-900 border-r border-slate-700 
        p-6 flex flex-col gap-8 shrink-0 overflow-y-auto z-50 transition-transform duration-300
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        <div className="flex justify-between items-center lg:hidden mb-4">
          <h1 className="text-xl font-black text-amber-500">ТКАЧ ЕПОХ</h1>
          <button onClick={onClose} className="text-slate-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div>
          <h2 className="text-lg font-bold text-amber-500 mb-4 flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            Завдання
          </h2>
          <div className="bg-slate-800/50 backdrop-blur rounded-xl p-4 border border-slate-700/50 shadow-inner">
            <p className="text-slate-300 italic text-sm leading-relaxed">
              "{quest}"
            </p>
          </div>
        </div>

        <div className="flex-1">
          <h2 className="text-lg font-bold text-emerald-500 mb-4 flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            Арсенал
          </h2>
          <div className="grid grid-cols-1 gap-4">
            {inventory.length > 0 ? (
              inventory.map((item, idx) => (
                <div 
                  key={idx} 
                  className="group bg-slate-800/40 rounded-xl overflow-hidden border border-slate-700/50 hover:border-emerald-500/50 transition-all hover:scale-[1.02] shadow-lg"
                >
                  {itemImages[item] ? (
                    <img src={itemImages[item]} alt={item} className="w-full h-24 object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
                  ) : (
                    <div className="w-full h-24 bg-slate-900/50 flex items-center justify-center">
                      <div className="w-6 h-6 border-2 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
                    </div>
                  )}
                  <div className="p-3">
                    <p className="text-xs font-bold text-slate-300 truncate uppercase tracking-tight">{item}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center">
                <p className="text-slate-600 text-sm italic">Ваша сумка порожня...</p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-auto pt-6 border-t border-slate-800">
          <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/50 text-[10px] text-slate-600 text-center uppercase tracking-widest">
            Версія 2.1 • Multi-Modal Engine
          </div>
        </div>
      </div>
    </>
  );
};

export default Sidebar;
