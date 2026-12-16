import React from 'react';
import { ChannelDefinition, ChannelState } from '../types';

interface Props {
  def: ChannelDefinition;
  state: ChannelState;
  midiChannel: number;
  isCompact?: boolean;
  channelDefaultLevel?: number;
  onUpdate: (updates: Partial<ChannelState>) => void;
  onSendMidi: (cc: number, value: number, desc?: string) => void;
  onOpenRename?: (def: ChannelDefinition, currentName: string) => void;
  onSetDefaultLevel?: (level: number) => void;
}

function parseChannelDisplay(rawName: string, id: string, category: string) {
  // If format is "Track X (Instrument)"
  const match = rawName.match(/^(?:Track\s*(\d+)|Path\s*([0-9A-Za-z]+))\s*\((.+)\)$/i);
  if (match) {
    if (match[1]) {
      return {
        badge: `TRK ${match[1]}`,
        mainTitle: match[3].trim(),
        subText: `Track ${match[1]}`
      };
    }
  }

  // If plain "Track X"
  const plainTrack = rawName.match(/^Track\s*(\d+)$/i);
  if (plainTrack) {
    return {
      badge: `TRK ${plainTrack[1]}`,
      mainTitle: `TRACK ${plainTrack[1]}`,
      subText: ''
    };
  }

  // Home master
  if (id === 'home' || rawName.toLowerCase().startsWith('home')) {
    return {
      badge: 'MASTER',
      mainTitle: 'HOME',
      subText: 'All Paths'
    };
  }

  // Song stem master
  if (id === 'song' || rawName.toLowerCase().startsWith('song')) {
    return {
      badge: 'SONG',
      mainTitle: 'ALL TRKS',
      subText: 'Stems Master'
    };
  }

  // Path 1A, 1B, 2A, 2B (map legacy internal IDs path_1c/path_1d -> 2A/2B)
  if (id.startsWith('path_')) {
    const pathLabelMap: Record<string, string> = {
      path_1a: '1A',
      path_1b: '1B',
      path_1c: '2A',
      path_1d: '2B'
    };
    const p = pathLabelMap[id] || id.replace('path_', '').toUpperCase();
    return {
      badge: 'PATH',
      mainTitle: p,
      subText: rawName
    };
  }

  // External inputs
  if (category === 'input') {
    return {
      badge: 'INPUT',
      mainTitle: rawName.toUpperCase(),
      subText: ''
    };
  }

  // Utility
  if (category === 'utility') {
    return {
      badge: 'UTIL',
      mainTitle: rawName.toUpperCase(),
      subText: ''
    };
  }

  const badge = id.startsWith('track_') ? `TRK ${id.replace('track_', '')}` : category.toUpperCase();
  return {
    badge,
    mainTitle: rawName.toUpperCase(),
    subText: ''
  };
}

function getChannelAccent(id: string, name: string, category: string): { color: string; border: string } {
  const low = (name + ' ' + id).toLowerCase();
  if (id === 'track_1' || low.includes('drum')) return { color: '#fbbf24', border: '#f59e0b' }; // Amber
  if (id === 'track_2' || low.includes('bass')) return { color: '#60a5fa', border: '#3b82f6' }; // Electric Blue
  if (id === 'track_3' || low.includes('piano') || low.includes('keys')) return { color: '#c084fc', border: '#a855f7' }; // Purple
  if (id === 'track_4' || low.includes('guitar')) return { color: '#34d399', border: '#10b981' }; // Emerald
  if (id === 'track_5' || low.includes('other')) return { color: '#2dd4bf', border: '#14b8a6' }; // Teal
  if (id === 'track_6' || low.includes('vocal') || low.includes('voc') || low.includes('mic')) return { color: '#f472b6', border: '#ec4899' }; // Pink
  if (id === 'track_7' || low.includes('click')) return { color: '#fde047', border: '#eab308' }; // Gold
  if (id === 'track_8' || low.includes('cue') || low.includes('guide') || low.includes('fx')) return { color: '#a78bfa', border: '#8b5cf6' }; // Violet
  if (category === 'master') return { color: '#94a3b8', border: '#64748b' };
  if (category === 'path') return { color: '#38bdf8', border: '#0284c7' };
  if (category === 'utility') return { color: '#fbbf24', border: '#d97706' };
  if (category === 'input') return { color: '#22d3ee', border: '#0891b2' };
  return { color: '#38bdf8', border: '#2563eb' };
}

export function levelToDb(val: number): string {
  if (val === 0) return '-∞ dB';
  // Map 100 to 0dB, 127 to +6dB, 1 to -48dB
  if (val === 100) return '0.0 dB';
  if (val > 100) {
    const db = ((val - 100) / 27) * 6;
    return `+${db.toFixed(1)} dB`;
  } else {
    const db = ((100 - val) / 100) * -48;
    return `${db.toFixed(1)} dB`;
  }
}

const FADER_TICKS = [
  { dbLabel: '+6', level: 127, bottomPct: 100, isBoost: true },
  { dbLabel: '+4', level: 118, bottomPct: 92.9, isBoost: true },
  { dbLabel: '+2', level: 109, bottomPct: 85.8, isBoost: true },
  { dbLabel: '0', level: 100, bottomPct: 78.7, isZero: true },
  { dbLabel: '-6', level: 88, bottomPct: 69.3 },
  { dbLabel: '-12', level: 75, bottomPct: 59.1 },
  { dbLabel: '-18', level: 63, bottomPct: 49.6 },
  { dbLabel: '-30', level: 38, bottomPct: 29.9 },
  { dbLabel: '-∞', level: 0, bottomPct: 0 },
];

function panToText(pan: number): string {
  if (pan === 64) return 'C';
  if (pan < 64) {
    const pct = Math.round(((64 - pan) / 64) * 100);
    return `L${pct}`;
  } else {
    const pct = Math.round(((pan - 64) / 63) * 100);
    return `R${pct}`;
  }
}

export const ChannelStrip: React.FC<Props> = ({
  def,
  state,
  midiChannel,
  isCompact,
  channelDefaultLevel,
  onUpdate,
  onSendMidi,
  onOpenRename,
  onSetDefaultLevel
}) => {
  const isUnused = state.isUnused ?? false;
  const currentFullName = state.name || def.name;
  const display = parseChannelDisplay(currentFullName, def.id, def.category);
  const accent = getChannelAccent(def.id, currentFullName, def.category);
  const defaultLvl = channelDefaultLevel ?? 100;

  // Fader Double-Tap / Double-Click Mobile Support
  const faderTouchStartRef = React.useRef<{ time: number; x: number; y: number } | null>(null);
  const faderLastTapRef = React.useRef<{ time: number; x: number; y: number } | null>(null);
  const lastDoubleTapTimeRef = React.useRef<number>(0);
  const lastFaderHandledTouchRef = React.useRef<number>(0);

  // Pan Double-Tap / Double-Click Mobile Support
  const panTouchStartRef = React.useRef<{ time: number; x: number; y: number } | null>(null);
  const panLastTapRef = React.useRef<{ time: number; x: number; y: number } | null>(null);
  const panLastDoubleTapTimeRef = React.useRef<number>(0);
  const lastPanHandledTouchRef = React.useRef<number>(0);

  const handleResetLevel = () => {
    onUpdate({ level: defaultLvl });
    onSendMidi(def.levelCC, defaultLvl, `${currentFullName} Level: Reset to ${levelToDb(defaultLvl)}`);
  };

  const handleResetPan = () => {
    onUpdate({ pan: 64 });
    onSendMidi(def.panCC, 64, `${currentFullName} Pan reset to Center`);
  };

  const handleFaderTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      faderTouchStartRef.current = {
        time: Date.now(),
        x: e.touches[0].clientX,
        y: e.touches[0].clientY
      };
    }
  };

  const handleFaderTouchEnd = (e: React.TouchEvent) => {
    if (!faderTouchStartRef.current || e.changedTouches.length === 0) return;
    const now = Date.now();
    if (now - lastFaderHandledTouchRef.current < 40) return;
    lastFaderHandledTouchRef.current = now;

    const touch = e.changedTouches[0];
    const { time: startTime, x: startX, y: startY } = faderTouchStartRef.current;
    faderTouchStartRef.current = null;

    const duration = now - startTime;
    const dist = Math.hypot(touch.clientX - startX, touch.clientY - startY);

    if (duration < 300 && dist < 22) {
      const lastTap = faderLastTapRef.current;
      if (lastTap && (now - lastTap.time) < 400 && (now - lastTap.time) > 40) {
        const tapDist = Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y);
        if (tapDist < 45) {
          faderLastTapRef.current = null;
          lastDoubleTapTimeRef.current = now;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(15); } catch {}
          }
          handleResetLevel();
          return;
        }
      }
      faderLastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
    } else {
      faderLastTapRef.current = null;
    }
  };

  const handlePanTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      panTouchStartRef.current = {
        time: Date.now(),
        x: e.touches[0].clientX,
        y: e.touches[0].clientY
      };
    }
  };

  const handlePanTouchEnd = (e: React.TouchEvent) => {
    if (!panTouchStartRef.current || e.changedTouches.length === 0) return;
    const now = Date.now();
    if (now - lastPanHandledTouchRef.current < 40) return;
    lastPanHandledTouchRef.current = now;

    const touch = e.changedTouches[0];
    const { time: startTime, x: startX, y: startY } = panTouchStartRef.current;
    panTouchStartRef.current = null;

    const duration = now - startTime;
    const dist = Math.hypot(touch.clientX - startX, touch.clientY - startY);

    if (duration < 300 && dist < 22) {
      const lastTap = panLastTapRef.current;
      if (lastTap && (now - lastTap.time) < 400 && (now - lastTap.time) > 40) {
        const tapDist = Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y);
        if (tapDist < 45) {
          panLastTapRef.current = null;
          panLastDoubleTapTimeRef.current = now;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(15); } catch {}
          }
          handleResetPan();
          return;
        }
      }
      panLastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
    } else {
      panLastTapRef.current = null;
    }
  };

  const handleLevelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (Date.now() - lastDoubleTapTimeRef.current < 250) {
      return;
    }
    const val = parseInt(e.target.value, 10);
    onUpdate({ level: val });
    onSendMidi(def.levelCC, val, `${currentFullName} Level: ${val} (${levelToDb(val)})`);
  };

  const handleTickClick = (e: React.MouseEvent, lvl: number, isZero?: boolean) => {
    e.stopPropagation();
    if (isZero) {
      handleResetLevel();
    } else {
      onUpdate({ level: lvl });
      onSendMidi(def.levelCC, lvl, `${currentFullName} Level: ${lvl} (${levelToDb(lvl)})`);
    }
  };

  const handleSetCurrentAsDefault = () => {
    if (onSetDefaultLevel) {
      onSetDefaultLevel(state.level);
    }
  };

  const handlePanChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (Date.now() - panLastDoubleTapTimeRef.current < 250) {
      return;
    }
    const val = parseInt(e.target.value, 10);
    onUpdate({ pan: val });
    onSendMidi(def.panCC, val, `${currentFullName} Pan: ${panToText(val)}`);
  };

  const handleToggleMute = () => {
    const next = !state.mute;
    onUpdate({ mute: next });
    // Helix Stadium 1.4: values >= 64 toggle state
    onSendMidi(def.muteCC, 127, `${currentFullName} Mute ${next ? 'ON' : 'OFF'}`);
  };

  const handleToggleSolo = () => {
    const next = !state.solo;
    onUpdate({ solo: next });
    // Helix Stadium 1.4: values >= 64 toggle state
    onSendMidi(def.soloCC, 127, `${currentFullName} Solo ${next ? 'ON' : 'OFF'}`);
  };

  const handleRename = () => {
    const current = state.name || def.name;
    const next = prompt(`New name for ${current}:`, current);
    if (next !== null && next.trim() !== '') {
      onUpdate({ name: next.trim() });
    }
  };

  const handleToggleUnused = () => {
    onUpdate({ isUnused: !isUnused });
  };

  const handleScribbleClick = () => {
    if (onOpenRename) {
      onOpenRename(def, currentFullName);
    } else {
      handleRename();
    }
  };

  return (
    <div className={`channel-strip ${isUnused ? 'unused' : ''} ${state.solo ? 'is-soloed' : ''} ${state.mute ? 'is-muted' : ''} ${isCompact ? 'compact' : ''}`}>
      {/* High-Visibility Console Scribble Strip (Digital Console OLED Display) */}
      <div
        className="scribble-strip"
        onClick={handleScribbleClick}
        title={`Click to rename channel / configure default level: ${currentFullName}`}
        style={{ '--accent-color': accent.color, '--accent-border': accent.border } as React.CSSProperties}
      >
        <div className="scribble-top-bar" style={{ backgroundColor: accent.border }} />

        <div className="scribble-meta-row">
          <span className="scribble-badge">{display.badge}</span>
          <span className="scribble-cc">CC{def.levelCC}</span>
        </div>

        <div className="scribble-main-title" style={{ color: accent.color }}>
          {display.mainTitle}
        </div>

        {display.subText ? (
          <div className="scribble-sub-text">{display.subText}</div>
        ) : (
          <div className="scribble-edit-hint">✎</div>
        )}
      </div>

      {/* Pan Section with Reset Button (Stadium 1.4 Feature) */}
      <div
        className="strip-pan-section"
        onTouchStart={handlePanTouchStart}
        onTouchEnd={handlePanTouchEnd}
      >
        <div className="strip-pan-row">
          <span className="pan-label">PAN</span>
          <button className="pan-reset-btn" onClick={handleResetPan} title="Reset to Center (64)">
            RESET
          </button>
        </div>
        <input
          type="range"
          min="0"
          max="127"
          value={state.pan}
          onChange={handlePanChange}
          onDoubleClick={handleResetPan}
          onTouchStart={handlePanTouchStart}
          onTouchEnd={handlePanTouchEnd}
          className="pan-slider"
          title={`Pan: ${panToText(state.pan)}\nDouble-click or double-tap to reset to Center`}
        />
        <span className="pan-value-text">{panToText(state.pan)}</span>
      </div>

      {/* Mute and Solo Buttons */}
      <div className="strip-buttons">
        <button
          className={`strip-btn mute ${state.mute ? 'active' : ''}`}
          onClick={handleToggleMute}
          title="Mute Channel (CC toggle)"
        >
          M
        </button>
        <button
          className={`strip-btn solo ${state.solo ? 'active' : ''}`}
          onClick={handleToggleSolo}
          title="Solo Channel (CC toggle)"
        >
          S
        </button>
      </div>

      {/* Fader Area */}
      <div
        className="strip-fader-area"
        onDoubleClick={handleResetLevel}
        onTouchStart={handleFaderTouchStart}
        onTouchEnd={handleFaderTouchEnd}
      >
        <div className="fader-track-ticks" onDoubleClick={handleResetLevel}>
          <div className="fader-ticks-inner">
            {FADER_TICKS.map((t) => (
              <div
                key={t.dbLabel}
                className={`fader-tick-item ${t.isBoost ? 'tick-boost' : ''} ${t.isZero ? 'tick-zero' : ''}`}
                style={{ bottom: `${t.bottomPct}%` }}
                onClick={(e) => handleTickClick(e, t.level, t.isZero)}
                title={t.isZero ? `Klik om te resetten naar ${levelToDb(defaultLvl)}` : `Instellen op ${t.dbLabel} dB (${levelToDb(t.level)})`}
              >
                <span className="tick-label">{t.dbLabel}</span>
                <span className="tick-mark-line" />
              </div>
            ))}
          </div>
        </div>
        <input
          type="range"
          min="0"
          max="127"
          value={state.level}
          onChange={handleLevelChange}
          onDoubleClick={handleResetLevel}
          onTouchStart={handleFaderTouchStart}
          onTouchEnd={handleFaderTouchEnd}
          className="fader-vertical"
          title={`Level: ${state.level} (${levelToDb(state.level)})\nDouble-click or double-tap to reset to ${levelToDb(defaultLvl)}`}
        />
      </div>

      {/* Footer dB readout & Unused toggle */}
      <div className="strip-footer">
        <div
          className="level-db-box"
          onClick={(e) => {
            if (e.shiftKey) {
              handleSetCurrentAsDefault();
            } else {
              handleResetLevel();
            }
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            handleResetLevel();
          }}
          title={`Level: ${state.level} (${levelToDb(state.level)})\n• Click to reset to default (${levelToDb(defaultLvl)})\n• Shift+Click to save current level as default`}
        >
          <span className="db-value-text">{levelToDb(state.level)}</span>
          <span className="db-reset-hint">↺</span>
        </div>
        <button
          className="unused-toggle-btn"
          onClick={handleToggleUnused}
          title="Toggle active/inactive (Helix Stadium 1.4 Grayed out view)"
        >
          {isUnused ? 'Make Active' : 'Unused'}
        </button>
      </div>
    </div>
  );
};
