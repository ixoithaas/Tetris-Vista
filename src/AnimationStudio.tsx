import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Play,
  Eye,
  LayoutGrid,
  X,
  CheckCircle2,
  CircleSlash,
} from 'lucide-react';
import {
  ANIMATION_CATALOG,
  AnimationKey,
  AnimationSettings,
} from './animations';

interface AnimationStudioProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AnimationSettings;
  onToggle: (key: AnimationKey) => void;
  onSolo: (key: AnimationKey) => void;
  onSetAll: (enabled: boolean) => void;
  onTriggerDemo: (key: AnimationKey) => void;
}

export const AnimationStudio: React.FC<AnimationStudioProps> = ({
  isOpen,
  onClose,
  settings,
  onToggle,
  onSolo,
  onSetAll,
  onTriggerDemo,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [autoSoloStep, setAutoSoloStep] = useState(true);

  const activeMeta = ANIMATION_CATALOG[selectedIndex];
  const enabledCount = Object.values(settings).filter(Boolean).length;

  const handleStep = (dir: -1 | 1) => {
    const nextIdx =
      (selectedIndex + dir + ANIMATION_CATALOG.length) %
      ANIMATION_CATALOG.length;
    setSelectedIndex(nextIdx);
    const meta = ANIMATION_CATALOG[nextIdx];
    if (autoSoloStep) {
      onSolo(meta.key);
    }
    onTriggerDemo(meta.key);
  };

  const handleSelectFromGrid = (idx: number, soloAndPreview: boolean) => {
    setSelectedIndex(idx);
    const meta = ANIMATION_CATALOG[idx];
    if (soloAndPreview) {
      onSolo(meta.key);
    }
    onTriggerDemo(meta.key);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(96vw,920px)] bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-2xl shadow-2xl shadow-black/60 text-slate-100 overflow-hidden"
        >
          {/* Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-950/70 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Sparkles size={17} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold tracking-wide text-white">
                    Animation Studio
                  </h3>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-slate-700">
                    {enabledCount}/{ANIMATION_CATALOG.length} active
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Step through one-by-one or toggle individual animations while watching the boards live.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetAll(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors"
                title="Enable all 9 animations"
              >
                <CheckCircle2 size={14} />
                All On
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetAll(false);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                title="Disable all animations"
              >
                <CircleSlash size={14} />
                All Off
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setExpanded((v) => !v);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  expanded
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                <LayoutGrid size={14} />
                {expanded ? 'Compact' : 'All 9 Options'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onClose();
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Close Animation Studio"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* One-by-One Inspector Strip */}
          <div className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleStep(-1);
                  }}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                  title="Previous animation"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs text-slate-300 min-w-[54px] text-center">
                  {selectedIndex + 1} / {ANIMATION_CATALOG.length}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleStep(1);
                  }}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                  title="Next animation"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeMeta.accent }}
                  />
                  <span className="font-bold text-sm text-white truncate">
                    {activeMeta.name}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {activeMeta.category}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                  {activeMeta.description}{' '}
                  <span className="text-slate-500">({activeMeta.triggerHint})</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <label className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-800/70 px-2.5 py-1.5 rounded-lg border border-slate-700/80 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSoloStep}
                  onChange={(e) => setAutoSoloStep(e.target.checked)}
                  className="accent-cyan-500 rounded"
                />
                Solo on step
              </label>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSolo(activeMeta.key);
                  onTriggerDemo(activeMeta.key);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                title="Turn off all other animations so you see only this one"
              >
                <Eye size={14} />
                Solo
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (!settings[activeMeta.key]) {
                    onToggle(activeMeta.key);
                  }
                  onTriggerDemo(activeMeta.key);
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-500/20 transition-colors"
              >
                <Play size={13} fill="currentColor" />
                Test FX
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggle(activeMeta.key);
                }}
                className={`w-12 h-7 rounded-full transition-colors relative border ${
                  settings[activeMeta.key]
                    ? 'bg-cyan-500 border-cyan-400'
                    : 'bg-slate-800 border-slate-700'
                }`}
                title={
                  settings[activeMeta.key]
                    ? 'Disable this animation'
                    : 'Enable this animation'
                }
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow absolute top-0.5 transition-transform ${
                    settings[activeMeta.key] ? 'translate-x-6' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Expandable All-9 Options Grid */}
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22 }}
                className="overflow-hidden border-t border-slate-800 bg-slate-950/60"
              >
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[42vh] overflow-y-auto">
                  {ANIMATION_CATALOG.map((item, idx) => {
                    const isEnabled = settings[item.key];
                    const isSelected = idx === selectedIndex;
                    return (
                      <div
                        key={item.key}
                        onClick={() => setSelectedIndex(idx)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-slate-800/90 border-cyan-500/60 shadow-md shadow-cyan-500/10'
                            : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-mono text-slate-500">
                                #{idx + 1}
                              </span>
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.accent }}
                              />
                              <h4 className="text-xs font-bold text-white truncate">
                                {item.name}
                              </h4>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              {item.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              onToggle(item.key);
                            }}
                            className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${
                              isEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                            }`}
                          >
                            <div
                              className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-all ${
                                isEnabled ? 'left-5.5' : 'left-1'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                          <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                            {item.category}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.currentTarget.blur();
                                handleSelectFromGrid(idx, true);
                              }}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                              title="Enable only this animation and preview it"
                            >
                              Solo
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.currentTarget.blur();
                                if (!isEnabled) onToggle(item.key);
                                handleSelectFromGrid(idx, false);
                              }}
                              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/30 transition-colors"
                              title="Trigger visual demo"
                            >
                              <Play size={10} fill="currentColor" />
                              Test
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
