import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Calendar, MapPin, Clock, Plus, Search, X, ChevronDown, CheckCircle2, AlertTriangle, Lightbulb, Edit3, Trash2, Minus, CalendarDays, Swords, Grid3X3, CircleDot, HelpCircle, CornerDownRight, SlidersHorizontal, ExternalLink, Tv } from 'lucide-react';
import { MatchEventIcon, FootballIcon, MATCH_EVENT_META } from '../../components/match/MatchEventIcon';
import { LineupEditorModal, PitchPlayer } from '../../components/match/FormationPitch';
import { fixtureApi, tournamentApi, playerApi, teamApi } from '../../services/api';
import { Match, Tournament } from '../../types';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard } from '../../components/ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, isPast, isToday } from 'date-fns';
import { toast } from 'sonner';
import { clsx } from 'clsx';

const statusColor: Record<string, any> = {
  scheduled: 'blue', live: 'red', completed: 'green', postponed: 'yellow', cancelled: 'gray', walkover: 'gray',
};

export const stageLabel: Record<string, string> = {
  group_stage: 'Group Stage', league: 'League', round_of_32: 'Round of 32',
  round_of_16: 'Round of 16', quarter_final: 'Quarter Final',
  semi_final: 'Semi Final', third_place: '3rd Place', final: 'Final',
};

// ─── Player Picker (replaces free-text player name input) ────────────────────

interface PlayerOption {
  _id: string;
  firstName: string;
  lastName: string;
  jerseyNumber?: number;
  position: string;
  photo?: string;
  teamId: string;
}

const PlayerPicker: React.FC<{
  label: string;
  players: PlayerOption[];
  value: string; // playerId
  onChange: (playerId: string, playerName: string) => void;
  placeholder?: string;
}> = ({ label, players, value, onChange, placeholder = 'Select player...' }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const selected = players.find(p => p._id === value);
  const filtered = players.filter(p =>
    `${p.firstName} ${p.lastName} ${p.jerseyNumber ?? ''} ${p.position}`
      .toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      {label && <label className="label mb-1 block">{label}</label>}
      <button
        type="button"
        className="input w-full text-left flex items-center justify-between gap-2"
        onClick={() => setOpen(o => !o)}
      >
        {selected ? (
          <span className="flex items-center gap-2 text-sm text-white">
            <span className="text-slate-400 font-mono text-xs w-5 text-center">{selected.jerseyNumber ?? '—'}</span>
            {selected.firstName} {selected.lastName}
            <span className="text-xs text-slate-500 ml-1">{selected.position}</span>
          </span>
        ) : (
          <span className="text-slate-500 text-sm">{placeholder}</span>
        )}
        <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 w-full mt-1 bg-pitch-700 border border-white/10 rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-white/5">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                autoFocus
                className="w-full bg-pitch-800 text-sm text-white pl-8 pr-3 py-1.5 rounded-lg border border-white/5 focus:outline-none focus:border-volt-400/40 placeholder-slate-600"
                placeholder="Search by name or number..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">No players found</p>
            ) : filtered.map(p => (
              <button
                key={p._id}
                type="button"
                className={clsx(
                  'w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-white/5 transition-colors',
                  value === p._id && 'bg-volt-400/10 text-volt-400'
                )}
                onClick={() => {
                  onChange(p._id, `${p.firstName} ${p.lastName}`);
                  setOpen(false);
                  setSearch('');
                }}
              >
                {p.photo ? (
                  <img src={p.photo} className="w-6 h-6 rounded object-cover shrink-0" />
                ) : (
                  <span className="w-6 h-6 rounded bg-pitch-600 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                    {p.jerseyNumber ?? '?'}
                  </span>
                )}
                <span className="flex-1 text-white">{p.firstName} {p.lastName}</span>
                <span className="text-xs text-slate-500">{p.position}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Match Card ───────────────────────────────────────────────────────────────

const MatchCard: React.FC<{
  match: Match;
  isAdmin?: boolean;
  canEditHomeLineup?: boolean;
  canEditAwayLineup?: boolean;
  tournamentSlug?: string;
  onUpdate?: () => void;
}> = ({ match, isAdmin, canEditHomeLineup, canEditAwayLineup, tournamentSlug, onUpdate }) => {
  const [showEventModal, setShowEventModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  // Legacy "Enter Result" for scheduled matches (adds events + completes in one shot)
  const [showResultModal, setShowResultModal] = useState(false);
  const [lineupSide, setLineupSide] = useState<'home' | 'away' | null>(null);
  const [lineupPlayers, setLineupPlayers] = useState<{ home: PitchPlayer[]; away: PitchPlayer[] }>({ home: [], away: [] });

  const openLineupEditor = async (side: 'home' | 'away') => {
    try {
      const res = await fixtureApi.getMatchPlayers(match._id);
      const d = res.data?.data;
      setLineupPlayers({ home: d?.homePlayers || [], away: d?.awayPlayers || [] });
      setLineupSide(side);
    } catch {
      toast.error('Failed to load squad players');
    }
  };

  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;
  const isLive = match.status === 'live';
  const isCompleted = match.status === 'completed';

  const notes = (() => { try { return JSON.parse((match as any).notes || '{}'); } catch { return {}; } })();
  const isTBD = notes.tbd === true;

  return (
    <>
      <Card className={clsx('overflow-hidden transition-all', isLive && 'border-ember-400/30 shadow-lg shadow-ember-400/10')}>
        {isLive && (
          <div className="bg-ember-400 px-4 py-1 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span className="text-xs font-black text-white uppercase tracking-wider">Live</span>
          </div>
        )}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Badge variant={statusColor[match.status] || 'gray'} size="sm">{stageLabel[match.stage] || match.stage}</Badge>
              {match.matchday && <span className="text-[10px] text-slate-600">MD {match.matchday}</span>}
              {match.groupName && <span className="text-[10px] text-slate-600">{match.groupName}</span>}
              {isTBD && <span className="text-[10px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded-full">TBD</span>}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="w-3 h-3" />
              {format(new Date(match.scheduledAt), 'HH:mm')}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex-1 text-right">
              {isTBD ? (
                <p className="font-bold text-amber-400 text-sm">{notes.homeSlotDesc || 'TBD'}</p>
              ) : (
                <div>
                  <p className="font-bold text-white text-base">{home?.name}</p>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    {home?.logo ? <img src={home.logo} className="w-4 h-4 rounded object-contain" /> : <div className="w-4 h-4 rounded" style={{ backgroundColor: home?.primaryColor || '#666' }} />}
                    <p className="text-xs text-slate-500">{home?.shortName}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex-shrink-0 text-center min-w-20">
              {isCompleted ? (
                <div>
                  <p className="font-display font-black text-2xl text-white">
                    {match.result?.homeScore} - {match.result?.awayScore}
                  </p>
                  {match.result?.penaltyShootout && (
                    <p className="text-[10px] text-slate-500">({match.result.homePenaltyScore}-{match.result.awayPenaltyScore} pens)</p>
                  )}
                </div>
              ) : isLive ? (
                <div className="bg-ember-400/10 border border-ember-400/30 rounded-xl px-4 py-1">
                  <p className="font-display font-black text-2xl text-ember-400">LIVE</p>
                </div>
              ) : (
                <div>
                  <p className="font-display font-black text-xl text-slate-600">VS</p>
                  <p className="text-[10px] text-volt-400">{format(new Date(match.scheduledAt), 'MMM d')}</p>
                </div>
              )}
            </div>

            <div className="flex-1">
              {isTBD ? (
                <p className="font-bold text-amber-400 text-sm">{notes.awaySlotDesc || 'TBD'}</p>
              ) : (
                <div>
                  <p className="font-bold text-white text-base">{away?.name}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {away?.logo ? <img src={away.logo} className="w-4 h-4 rounded object-contain" /> : <div className="w-4 h-4 rounded" style={{ backgroundColor: away?.primaryColor || '#666' }} />}
                    <p className="text-xs text-slate-500">{away?.shortName}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Event pills */}
          {(isCompleted || isLive) && match.events?.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap gap-1.5">
              {match.events.filter((e: any) => e.type === 'goal' || e.type === 'penalty_goal').slice(0, 5).map((e: any, i: number) => (
                <span key={i} className="inline-flex items-center gap-1 text-[10px] text-slate-400 bg-pitch-800 px-2 py-0.5 rounded-full">
                  <MatchEventIcon type={e.type} className="w-3 h-3" /> {e.playerName} {e.minute}'
                </span>
              ))}
              {match.events.filter((e: any) => e.type === 'yellow_card').slice(0, 3).map((e: any, i: number) => (
                <span key={i} className="inline-flex items-center gap-1 text-[10px] text-volt-400 bg-pitch-800 px-2 py-0.5 rounded-full">
                  <MatchEventIcon type="yellow_card" className="w-2.5 h-3" /> {e.playerName} {e.minute}'
                </span>
              ))}
            </div>
          )}

          {match.venue && (
            <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-600">
              <MapPin className="w-3 h-3" />
              {match.venue}
            </div>
          )}

          {!isTBD && (isAdmin || canEditHomeLineup || canEditAwayLineup || tournamentSlug) && (
            <div className="mt-3 pt-3 border-t border-white/5 flex gap-2 flex-wrap items-center">
              {isAdmin && match.status === 'scheduled' && (
                <Button size="xs" variant="secondary" onClick={async () => {
                  try { await fixtureApi.setLive(match._id); toast.success('Match is now live'); onUpdate?.(); }
                  catch (err: any) { toast.error(err.response?.data?.message || 'Failed'); }
                }}>Start Match</Button>
              )}
              {isAdmin && match.status === 'scheduled' && (
                <Button size="xs" onClick={() => setShowResultModal(true)}>Enter Result</Button>
              )}
              {isAdmin && isLive && (
                <>
                  <Button size="xs" variant="secondary" onClick={() => setShowEventModal(true)}
                    icon={<Plus className="w-3 h-3" />}>
                    Add Event
                  </Button>
                  <Button size="xs" onClick={() => setShowCompleteModal(true)}>
                    Complete Match
                  </Button>
                </>
              )}
              {canEditHomeLineup && (
                <Button size="xs" variant="secondary" icon={<SlidersHorizontal className="w-3 h-3" />} onClick={() => openLineupEditor('home')}>
                  {home?.shortName || 'Home'} Lineup
                </Button>
              )}
              {canEditAwayLineup && (
                <Button size="xs" variant="secondary" icon={<SlidersHorizontal className="w-3 h-3" />} onClick={() => openLineupEditor('away')}>
                  {away?.shortName || 'Away'} Lineup
                </Button>
              )}
              {isAdmin && (
                <a
                  href={`/broadcast/${match._id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 transition-colors"
                  title="Open full-screen stadium projector broadcast view"
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Broadcast</span>
                </a>
              )}
              {tournamentSlug && (
                <Link
                  to={`/t/${tournamentSlug}/match/${match._id}`}
                  className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-volt-400 hover:text-volt-300 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Match Page</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Interactive Pitch Lineup Editor */}
      {lineupSide && (
        <LineupEditorModal
          isOpen={Boolean(lineupSide)}
          onClose={() => setLineupSide(null)}
          matchId={match._id}
          side={lineupSide}
          team={lineupSide === 'home' ? home : away}
          players={lineupSide === 'home' ? lineupPlayers.home : lineupPlayers.away}
          initialLineup={lineupSide === 'home' ? match.lineups?.home : match.lineups?.away}
          onSaved={() => { onUpdate?.(); }}
        />
      )}

      {/* Live event panel */}
      <LiveEventModal
        isOpen={showEventModal}
        onClose={() => setShowEventModal(false)}
        match={match}
        onSaved={() => { onUpdate?.(); }}
      />

      {/* Complete match modal */}
      <CompleteMatchModal
        isOpen={showCompleteModal}
        onClose={() => setShowCompleteModal(false)}
        match={match}
        onSaved={() => { setShowCompleteModal(false); onUpdate?.(); }}
      />

      {/* Legacy: scheduled match result entry */}
      <EnterResultModal
        isOpen={showResultModal}
        onClose={() => setShowResultModal(false)}
        match={match}
        onSaved={() => { setShowResultModal(false); onUpdate?.(); }}
      />
    </>
  );
};

// ─── Live Event Modal (Fast One-Tap Live Scoring) ────────────────────────────
const EVENT_TYPES_ORDERED = [
  'goal',
  'penalty_goal',
  'own_goal',
  'yellow_card',
  'red_card',
  'yellow_red_card',
  'substitution',
  'penalty_missed',
] as const;

const QUICK_MINUTES = [15, 30, 45, 60, 75, 90];

const EMPTY_EVENT = (lastMinute = 1): EventEntry => ({
  type: 'goal', minute: lastMinute, teamId: '', playerId: '', playerName: '',
});

const LiveEventModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  match: Match;
  onSaved: () => void;
}> = ({ isOpen, onClose, match, onSaved }) => {
  const [matchPlayers, setMatchPlayers] = useState<{ homePlayers: PlayerOption[]; awayPlayers: PlayerOption[] } | null>(null);
  const [playersLoading, setPlayersLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [form, setForm] = useState<EventEntry>(EMPTY_EVENT());
  const [minuteInput, setMinuteInput] = useState('1');
  const [extraMinuteInput, setExtraMinuteInput] = useState('');

  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;
  const homeId = home?._id || '';
  const awayId = away?._id || '';

  const events: any[] = match.events || [];
  const validMinutes = events
    .map((e) => Number(e.minute))
    .filter((m) => Number.isFinite(m) && m >= 1 && m <= 120);
  const lastLoggedMinute = validMinutes.length > 0 ? Math.max(...validMinutes) : 1;

  // Live derived score for instant scoreboard feedback
  const scoreFor = (tid: string) =>
    events.filter((e: any) => (e.type === 'goal' || e.type === 'penalty_goal') && (e.teamId?._id || e.teamId) === tid).length +
    events.filter((e: any) => e.type === 'own_goal' && (e.teamId?._id || e.teamId) !== tid).length;

  useEffect(() => {
    if (!isOpen) return;
    setPlayersLoading(true);
    fixtureApi.getMatchPlayers(match._id)
      .then((r: any) => setMatchPlayers(r.data.data))
      .catch(() => setMatchPlayers(null))
      .finally(() => setPlayersLoading(false));
    setEditingEventId(null);
    setForm({ ...EMPTY_EVENT(lastLoggedMinute), teamId: homeId });
    setMinuteInput(String(lastLoggedMinute));
    setExtraMinuteInput('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, match._id]);

  const getTeamPlayers = (teamId: string): PlayerOption[] => {
    if (!matchPlayers) return [];
    return teamId === homeId ? matchPlayers.homePlayers : matchPlayers.awayPlayers;
  };

  const updateForm = (patch: Partial<EventEntry>) => setForm(prev => ({ ...prev, ...patch }));

  const startEdit = (event: any) => {
    setEditingEventId(event._id);
    setForm({
      type: event.type,
      minute: event.minute,
      extraMinute: event.extraMinute,
      teamId: event.teamId?._id || event.teamId || homeId,
      playerId: event.playerId?._id || event.playerId || '',
      playerName: event.playerName || '',
      secondaryPlayerId: event.secondaryPlayerId?._id || event.secondaryPlayerId || '',
      secondaryPlayerName: event.secondaryPlayerName || '',
    });
    setMinuteInput(String(event.minute ?? 1));
    setExtraMinuteInput(event.extraMinute != null ? String(event.extraMinute) : '');
  };

  const cancelEdit = () => {
    setEditingEventId(null);
    setForm({ ...EMPTY_EVENT(lastLoggedMinute), teamId: form.teamId || homeId });
    setMinuteInput(String(lastLoggedMinute));
    setExtraMinuteInput('');
  };

  const setMinuteValue = (val: number) => {
    const clamped = Math.min(120, Math.max(1, Math.round(val)));
    setMinuteInput(String(clamped));
    updateForm({ minute: clamped });
  };

  const handleSave = async () => {
    if (!form.playerId && !form.playerName) {
      toast.error('Select a player for this event'); return;
    }
    const parsedMinute = Number(minuteInput);
    if (!minuteInput.trim() || !Number.isInteger(parsedMinute) || parsedMinute < 1 || parsedMinute > 120) {
      toast.error('Minute must be a whole number between 1 and 120'); return;
    }
    const parsedExtra = extraMinuteInput.trim() ? Number(extraMinuteInput) : undefined;
    if (parsedExtra !== undefined && (!Number.isInteger(parsedExtra) || parsedExtra < 1 || parsedExtra > 15)) {
      toast.error('Stoppage time must be between 1 and 15 minutes'); return;
    }
    const payload: EventEntry = {
      ...form,
      minute: parsedMinute,
      extraMinute: parsedExtra,
    };
    setSaving(true);
    try {
      if (editingEventId) {
        await fixtureApi.editEvent(match._id, editingEventId, payload);
        toast.success('Event updated & broadcast live');
      } else {
        await fixtureApi.addEvent(match._id, payload);
        toast.success(`${MATCH_EVENT_META[form.type]?.label || 'Event'} logged & broadcast live`);
      }
      setEditingEventId(null);
      setForm({ ...EMPTY_EVENT(parsedMinute), teamId: form.teamId || homeId });
      setMinuteInput(String(parsedMinute));
      setExtraMinuteInput('');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (eventId: string) => {
    setDeletingId(eventId);
    try {
      await fixtureApi.deleteEvent(match._id, eventId);
      toast.success('Event removed');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally {
      setDeletingId(null);
    }
  };

  const teamPlayers = getTeamPlayers(form.teamId);
  const needsAssist = form.type === 'goal' || form.type === 'penalty_goal';
  const needsOff = form.type === 'substitution';
  const activeMeta = MATCH_EVENT_META[form.type] || MATCH_EVENT_META.goal;

  return (
    <Modal isOpen={isOpen} onClose={onClose}
      title={`Live Match Console — ${home?.shortName} vs ${away?.shortName}`} size="xl">
      <div className="space-y-4">
        {/* Live Scoreboard Strip */}
        <div className="flex items-center justify-between bg-pitch-900 border border-white/10 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: home?.primaryColor || '#3b82f6' }} />
            <span className="text-sm font-bold text-white truncate">{home?.name}</span>
          </div>
          <div className="flex items-center gap-3 px-4">
            <span className="font-display font-bold text-2xl text-volt-400 tabular-nums">{scoreFor(homeId)}</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-red-400 bg-red-500/15 border border-red-500/30 px-2 py-0.5 rounded-full animate-pulse">LIVE</span>
            <span className="font-display font-bold text-2xl text-volt-400 tabular-nums">{scoreFor(awayId)}</span>
          </div>
          <div className="flex items-center justify-end gap-2.5 flex-1 min-w-0">
            <span className="text-sm font-bold text-white truncate text-right">{away?.name}</span>
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: away?.primaryColor || '#ef4444' }} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* LEFT: Fast Event Entry */}
          <div className="lg:col-span-3 bg-pitch-800 border border-white/10 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                {editingEventId ? <Edit3 className="w-3.5 h-3.5 text-volt-400" /> : <Plus className="w-3.5 h-3.5 text-volt-400" />}
                {editingEventId ? 'Edit Event' : 'Quick Log Event'}
              </p>
              {editingEventId && (
                <button type="button" onClick={cancelEdit} className="text-xs text-slate-400 hover:text-white">
                  Cancel edit
                </button>
              )}
            </div>

            {/* Step 1: Event Type Tile Grid */}
            <div className="grid grid-cols-4 gap-2">
              {EVENT_TYPES_ORDERED.map((typeKey) => {
                const meta = MATCH_EVENT_META[typeKey];
                const isSelected = form.type === typeKey;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => updateForm({ type: typeKey, secondaryPlayerId: undefined, secondaryPlayerName: undefined })}
                    className={clsx(
                      'flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl border text-[11px] font-semibold transition-all active:scale-95',
                      isSelected
                        ? `${meta.bg} ${meta.border} ${meta.accent} ring-1 ring-current`
                        : 'bg-pitch-900/60 border-white/5 text-slate-400 hover:border-white/20 hover:text-white'
                    )}
                  >
                    <MatchEventIcon type={typeKey} className="w-5 h-5" />
                    <span className="leading-tight text-center">{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Step 2: Team Switcher */}
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: homeId, team: home, label: 'HOME' },
                { id: awayId, team: away, label: 'AWAY' },
              ].map(({ id: tid, team, label }) => {
                const active = form.teamId === tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => updateForm({ teamId: tid, playerId: '', playerName: '', secondaryPlayerId: undefined, secondaryPlayerName: undefined })}
                    className={clsx(
                      'flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-all text-left',
                      active
                        ? 'border-volt-400/60 bg-volt-400/10 text-white'
                        : 'border-white/10 bg-pitch-900/50 text-slate-400 hover:border-white/25'
                    )}
                  >
                    <span className="w-3.5 h-3.5 rounded-md flex-shrink-0" style={{ backgroundColor: team?.primaryColor || '#64748b' }} />
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase tracking-wider opacity-60 font-bold">{label}</p>
                      <p className="text-xs font-bold truncate">{team?.name || team?.shortName}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Step 3: Minute Controls */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMinuteValue((Number(minuteInput) || 1) - 1)}
                  className="w-10 h-10 rounded-xl bg-pitch-900 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white hover:border-white/25 transition-colors"
                  aria-label="Decrease minute"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    className="input text-center font-mono font-bold text-lg text-volt-400 h-10"
                    placeholder="Min (1-120)"
                    value={minuteInput}
                    onChange={e => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                      if (digits === '') {
                        setMinuteInput('');
                        return;
                      }
                      const num = Number(digits);
                      if (num > 120) {
                        setMinuteInput('120');
                        updateForm({ minute: 120 });
                      } else {
                        setMinuteInput(digits.replace(/^0+(?=\d)/, ''));
                        if (num >= 1) updateForm({ minute: num });
                      }
                    }}
                    onBlur={() => {
                      if (!minuteInput || Number(minuteInput) < 1) {
                        setMinuteValue(1);
                      } else if (Number(minuteInput) > 120) {
                        setMinuteValue(120);
                      }
                    }}
                    onFocus={e => e.currentTarget.select()}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    className="input text-center font-mono text-sm w-20 h-10"
                    placeholder="+min"
                    value={extraMinuteInput}
                    onChange={e => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                      if (digits === '') {
                        setExtraMinuteInput('');
                        updateForm({ extraMinute: undefined });
                        return;
                      }
                      const num = Number(digits);
                      if (num > 15) {
                        setExtraMinuteInput('15');
                        updateForm({ extraMinute: 15 });
                      } else {
                        setExtraMinuteInput(digits.replace(/^0+(?=\d)/, ''));
                        updateForm({ extraMinute: num >= 1 ? num : undefined });
                      }
                    }}
                    onFocus={e => e.currentTarget.select()}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMinuteValue((Number(minuteInput) || 0) + 1)}
                  className="w-10 h-10 rounded-xl bg-pitch-900 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white hover:border-white/25 transition-colors"
                  aria-label="Increase minute"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {QUICK_MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMinuteValue(m)}
                    className={clsx(
                      'flex-1 min-w-[44px] py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors',
                      Number(minuteInput) === m
                        ? 'bg-volt-400/20 border-volt-400/50 text-volt-400'
                        : 'bg-pitch-900/50 border-white/5 text-slate-400 hover:text-white'
                    )}
                  >
                    {m}'
                  </button>
                ))}
              </div>
            </div>

            {/* Step 4: Player Pickers */}
            {playersLoading && (
              <p className="text-xs text-slate-500 text-center py-1">Loading rosters…</p>
            )}

            {matchPlayers ? (
              <PlayerPicker
                label={needsOff ? 'Player Off' : 'Player'}
                players={teamPlayers}
                value={form.playerId}
                onChange={(id, name) => updateForm({ playerId: id, playerName: name })}
              />
            ) : (
              <input className="input text-sm w-full" placeholder="Player name"
                value={form.playerName}
                onChange={e => updateForm({ playerName: e.target.value, playerId: '' })} />
            )}

            {needsAssist && (
              matchPlayers ? (
                <PlayerPicker
                  label="Assist (optional)"
                  players={teamPlayers.filter((p) => p._id !== form.playerId)}
                  value={form.secondaryPlayerId ?? ''}
                  onChange={(id, name) => updateForm({ secondaryPlayerId: id, secondaryPlayerName: name })}
                  placeholder="No assist…"
                />
              ) : (
                <input className="input text-sm w-full" placeholder="Assist (optional)"
                  value={form.secondaryPlayerName ?? ''}
                  onChange={e => updateForm({ secondaryPlayerName: e.target.value })} />
              )
            )}

            {needsOff && (
              matchPlayers ? (
                <PlayerPicker
                  label="Player On"
                  players={teamPlayers.filter((p) => p._id !== form.playerId)}
                  value={form.secondaryPlayerId ?? ''}
                  onChange={(id, name) => updateForm({ secondaryPlayerId: id, secondaryPlayerName: name })}
                  placeholder="Select player coming on…"
                />
              ) : (
                <input className="input text-sm w-full" placeholder="Player coming on"
                  value={form.secondaryPlayerName ?? ''}
                  onChange={e => updateForm({ secondaryPlayerName: e.target.value })} />
              )
            )}

            <div className="flex gap-2 pt-1">
              <Button size="md" isLoading={saving} onClick={handleSave} className="flex-1" icon={<MatchEventIcon type={form.type} className="w-4 h-4" />}>
                {editingEventId ? 'Save Changes' : `Log ${activeMeta.label}`}
              </Button>
            </div>
          </div>

          {/* RIGHT: Live Timeline */}
          <div className="lg:col-span-2 bg-pitch-900/50 border border-white/5 rounded-2xl p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Timeline ({events.length})</p>
              <span className="text-[10px] text-field-400 font-semibold">Broadcasts instantly</span>
            </div>
            {events.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 text-slate-600 text-xs text-center gap-2">
                <FootballIcon className="w-8 h-8 opacity-30" />
                <p>No events logged yet</p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {[...events].sort((a, b) => (b.minute || 0) - (a.minute || 0)).map((ev: any) => (
                  <div key={ev._id}
                    className={clsx(
                      'flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-all',
                      editingEventId === ev._id
                        ? 'border-volt-400/50 bg-volt-400/10'
                        : 'border-white/5 bg-pitch-800'
                    )}>
                    <MatchEventIcon type={ev.type} className="w-4 h-4 flex-shrink-0" />
                    <span className="text-slate-400 font-mono font-bold w-8 shrink-0">
                      {ev.minute}'{ev.extraMinute ? `+${ev.extraMinute}` : ''}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold truncate">{ev.playerName}</p>
                      {ev.secondaryPlayerName && (
                        <p className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                          <CornerDownRight className="w-3 h-3 flex-shrink-0" />
                          {ev.secondaryPlayerName}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        className="p-1 text-slate-400 hover:text-volt-400 rounded transition-colors"
                        onClick={() => editingEventId === ev._id ? cancelEdit() : startEdit(ev)}
                        title="Edit event"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        className="p-1 text-slate-400 hover:text-ember-400 rounded transition-colors"
                        disabled={deletingId === ev._id}
                        onClick={() => handleDelete(ev._id)}
                        title="Delete event"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
};

// ─── Complete Match Modal ─────────────────────────────────────────────────────
// Final score + extra time / penalties / referee / attendance / MOTM.

const completeSchema = z.object({
  homeScore: z.number().min(0),
  awayScore: z.number().min(0),
  extraTime: z.boolean().optional(),
  penaltyShootout: z.boolean().optional(),
  homePenaltyScore: z.number().min(0).optional(),
  awayPenaltyScore: z.number().min(0).optional(),
  referee: z.string().optional(),
  attendance: z.number().min(0).optional(),
  manOfMatch: z.string().optional(),
});
type CompleteForm = z.infer<typeof completeSchema>;

const CompleteMatchModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  match: Match;
  onSaved: () => void;
}> = ({ isOpen, onClose, match, onSaved }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [matchPlayers, setMatchPlayers] = useState<{ homePlayers: PlayerOption[]; awayPlayers: PlayerOption[] } | null>(null);
  const [motmPlayerId, setMotmPlayerId] = useState('');

  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<CompleteForm>({
    resolver: zodResolver(completeSchema),
    defaultValues: { homeScore: 0, awayScore: 0 },
  });
  const penaltyShootout = watch('penaltyShootout');

  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;
  const homeId = home?._id || '';
  const awayId = away?._id || '';

  useEffect(() => {
    if (!isOpen) return;
    reset({ homeScore: 0, awayScore: 0 });
    setMotmPlayerId('');
    fixtureApi.getMatchPlayers(match._id)
      .then((r: any) => setMatchPlayers(r.data.data))
      .catch(() => setMatchPlayers(null));
  }, [isOpen, match._id]);

  const allPlayers: PlayerOption[] = matchPlayers
    ? [...(matchPlayers.homePlayers || []), ...(matchPlayers.awayPlayers || [])]
    : [];

  // Derive score from events as a hint
  const goalCount = (teamId: string) =>
    (match.events || []).filter((e: any) =>
      (e.type === 'goal' || e.type === 'penalty_goal') && (e.teamId?._id || e.teamId) === teamId
    ).length +
    (match.events || []).filter((e: any) =>
      e.type === 'own_goal' && (e.teamId?._id || e.teamId) !== teamId
    ).length;

  const suggestedHome = goalCount(homeId);
  const suggestedAway = goalCount(awayId);

  const onSubmit = async (data: CompleteForm) => {
    setIsLoading(true);
    try {
      await fixtureApi.completeMatch(match._id, {
        ...data,
        ...(motmPlayerId && { manOfMatch: motmPlayerId }),
      });
      toast.success('Match completed!');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose}
      title={`Complete Match — ${home?.shortName} vs ${away?.shortName}`} size="lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

        {/* Score hint from events */}
        {(suggestedHome > 0 || suggestedAway > 0) && (
          <div className="bg-volt-400/5 border border-volt-400/20 rounded-xl px-4 py-2 text-xs text-volt-400">
            <Lightbulb className="w-3.5 h-3.5 flex-shrink-0 inline mr-1" /> Based on logged events: {home?.shortName} {suggestedHome} – {suggestedAway} {away?.shortName}
          </div>
        )}

        {/* Score */}
        <div className="bg-pitch-900 rounded-xl p-4">
          <div className="flex items-center justify-around gap-4">
            <div className="text-center flex-1">
              <div className="flex items-center gap-1.5 justify-center mb-1">
                {home?.logo && <img src={home.logo} className="w-5 h-5 rounded object-contain" />}
                <p className="font-bold text-white text-sm">{home?.name}</p>
              </div>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display mx-auto"
                error={errors.homeScore?.message}
                {...register('homeScore', { valueAsNumber: true })} />
            </div>
            <span className="text-slate-500 text-3xl font-mono shrink-0">—</span>
            <div className="text-center flex-1">
              <div className="flex items-center gap-1.5 justify-center mb-1">
                {away?.logo && <img src={away.logo} className="w-5 h-5 rounded object-contain" />}
                <p className="font-bold text-white text-sm">{away?.name}</p>
              </div>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display mx-auto"
                error={errors.awayScore?.message}
                {...register('awayScore', { valueAsNumber: true })} />
            </div>
          </div>
        </div>

        {/* Options */}
        <div className="grid grid-cols-2 gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('extraTime')} className="rounded" />
            <span className="text-sm text-slate-300">Extra Time</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('penaltyShootout')} className="rounded" />
            <span className="text-sm text-slate-300">Penalty Shootout</span>
          </label>
        </div>

        {penaltyShootout && (
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${home?.shortName} Penalties`} type="number" min={0}
              {...register('homePenaltyScore', { valueAsNumber: true })} />
            <Input label={`${away?.shortName} Penalties`} type="number" min={0}
              {...register('awayPenaltyScore', { valueAsNumber: true })} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Input label="Referee" placeholder="Referee name" {...register('referee')} />
          <Input label="Attendance" type="number" min={0} placeholder="0"
            {...register('attendance', { valueAsNumber: true })} />
        </div>

        {/* Man of the match */}
        {allPlayers.length > 0 && (
          <PlayerPicker
            label="Man of the Match (optional)"
            players={allPlayers}
            value={motmPlayerId}
            onChange={(id) => setMotmPlayerId(id)}
            placeholder="Select player…"
          />
        )}

        <div className="flex gap-3 pt-2">
          <Button type="submit" isLoading={isLoading} className="flex-1">Complete Match</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Enter Result Modal (with player picker) ──────────────────────────────────

const resultSchema = z.object({
  homeScore: z.number().min(0),
  awayScore: z.number().min(0),
  extraTime: z.boolean().optional(),
  penaltyShootout: z.boolean().optional(),
  homePenaltyScore: z.number().min(0).optional(),
  awayPenaltyScore: z.number().min(0).optional(),
  referee: z.string().optional(),
  attendance: z.number().min(0).optional(),
});

type ResultForm = z.infer<typeof resultSchema>;

interface EventEntry {
  [key: string]: unknown;
  type: string;
  minute: number;
  extraMinute?: number;
  teamId: string;
  playerId: string;
  playerName: string;
  secondaryPlayerId?: string;
  secondaryPlayerName?: string;
}

const EnterResultModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  match: Match;
  onSaved: () => void;
}> = ({ isOpen, onClose, match, onSaved }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [matchPlayers, setMatchPlayers] = useState<{ homePlayers: PlayerOption[]; awayPlayers: PlayerOption[] } | null>(null);
  const [playersLoading, setPlayersLoading] = useState(false);

  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<ResultForm>({
    resolver: zodResolver(resultSchema),
    defaultValues: { homeScore: 0, awayScore: 0 },
  });
  const penaltyShootout = watch('penaltyShootout');
  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;

  // Load players when modal opens
  useEffect(() => {
    if (!isOpen) return;
    reset({ homeScore: 0, awayScore: 0 });
    setEvents([]);
    setPlayersLoading(true);
    fixtureApi.getMatchPlayers(match._id)
      .then((r: any) => setMatchPlayers(r.data.data))
      .catch(() => setMatchPlayers(null))
      .finally(() => setPlayersLoading(false));
  }, [isOpen, match._id]);

  const allPlayers = matchPlayers
    ? [...(matchPlayers.homePlayers || []), ...(matchPlayers.awayPlayers || [])]
    : [];

  const homeId = (home as any)?._id || '';
  const awayId = (away as any)?._id || '';

  const getTeamPlayers = (teamId: string): PlayerOption[] => {
    if (!matchPlayers) return [];
    return teamId === homeId ? matchPlayers.homePlayers : matchPlayers.awayPlayers;
  };

  const updateEvent = (i: number, patch: Partial<EventEntry>) => {
    setEvents(prev => prev.map((e, idx) => idx === i ? { ...e, ...patch } : e));
  };

  const addEvent = () => {
    setEvents(prev => [...prev, {
      type: 'goal', minute: 45, teamId: homeId, playerId: '', playerName: '',
    }]);
  };

  const removeEvent = (i: number) => setEvents(prev => prev.filter((_, idx) => idx !== i));

  const onSubmit = async (data: ResultForm) => {
    // Validate events
    for (const ev of events) {
      if (!ev.playerId && !ev.playerName) {
        toast.error('All events need a player selected'); return;
      }
    }
    setIsLoading(true);
    try {
      await fixtureApi.updateResult(match._id, { ...data, events });
      toast.success('Result saved!');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save result');
    } finally {
      setIsLoading(false);
    }
  };

  const needsAssist = (type: string) => type === 'goal' || type === 'penalty_goal';
  const needsOff = (type: string) => type === 'substitution';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Enter Result — ${home?.shortName} vs ${away?.shortName}`} size="xl">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {/* Score */}
        <div className="bg-pitch-900 rounded-xl p-4">
          <div className="flex items-center justify-around gap-4">
            <div className="text-center flex-1">
              <div className="flex items-center gap-1.5 justify-center mb-1">
                {home?.logo && <img src={home.logo} className="w-5 h-5 rounded object-contain" />}
                <p className="font-bold text-white text-sm">{home?.name}</p>
              </div>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display mx-auto"
                error={errors.homeScore?.message} {...register('homeScore', { valueAsNumber: true })} />
            </div>
            <span className="text-slate-500 text-3xl font-mono shrink-0">—</span>
            <div className="text-center flex-1">
              <div className="flex items-center gap-1.5 justify-center mb-1">
                {away?.logo && <img src={away.logo} className="w-5 h-5 rounded object-contain" />}
                <p className="font-bold text-white text-sm">{away?.name}</p>
              </div>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display mx-auto"
                error={errors.awayScore?.message} {...register('awayScore', { valueAsNumber: true })} />
            </div>
          </div>
        </div>

        {/* Options */}
        <div className="grid grid-cols-2 gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('extraTime')} className="rounded" />
            <span className="text-sm text-slate-300">Extra Time</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('penaltyShootout')} className="rounded" />
            <span className="text-sm text-slate-300">Penalty Shootout</span>
          </label>
        </div>

        {penaltyShootout && (
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${home?.shortName} Penalties`} type="number" min={0} {...register('homePenaltyScore', { valueAsNumber: true })} />
            <Input label={`${away?.shortName} Penalties`} type="number" min={0} {...register('awayPenaltyScore', { valueAsNumber: true })} />
          </div>
        )}

        {/* Match events */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="section-title">Match Events</p>
            <Button type="button" size="xs" variant="secondary" onClick={addEvent} icon={<Plus className="w-3 h-3" />}>
              Add Event
            </Button>
          </div>

          {playersLoading && (
            <div className="text-xs text-slate-500 text-center py-2">Loading team rosters…</div>
          )}

          {!matchPlayers && !playersLoading && (
            <div className="text-xs text-amber-400 bg-amber-400/10 border border-amber-400/20 rounded-lg px-3 py-2 mb-3 flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Could not load team rosters. Player names must be typed manually.</span>
            </div>
          )}

          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {events.map((event, i) => {
              const teamPlayers = getTeamPlayers(event.teamId);
              return (
                <div key={i} className="bg-pitch-800 border border-white/5 rounded-xl p-3 space-y-2">
                  {/* Row 1: type, minute, team */}
                  <div className="grid grid-cols-3 gap-2">
                    <select className="input text-xs" value={event.type}
                      onChange={e => updateEvent(i, { type: e.target.value, playerId: '', playerName: '', secondaryPlayerId: undefined, secondaryPlayerName: undefined })}>
                      <option value="goal">Goal</option>
                      <option value="penalty_goal">Penalty Goal</option>
                      <option value="own_goal">Own Goal</option>
                      <option value="yellow_card">Yellow Card</option>
                      <option value="red_card">Red Card</option>
                      <option value="yellow_red_card">2nd Yellow (Red)</option>
                      <option value="substitution">Substitution</option>
                      <option value="penalty_missed">Penalty Missed</option>
                    </select>
                    <div className="flex gap-1">
                      <input type="number" min={1} max={120} className="input text-xs w-full" placeholder="Min" value={event.minute}
                        onChange={e => updateEvent(i, { minute: Number(e.target.value) })} />
                      <input type="number" min={1} max={15} className="input text-xs w-full" placeholder="+'"
                        value={event.extraMinute ?? ''}
                        onChange={e => updateEvent(i, { extraMinute: e.target.value ? Number(e.target.value) : undefined })} />
                    </div>
                    <select className="input text-xs" value={event.teamId}
                      onChange={e => updateEvent(i, { teamId: e.target.value, playerId: '', playerName: '' })}>
                      <option value={homeId}>{home?.shortName}</option>
                      <option value={awayId}>{away?.shortName}</option>
                    </select>
                  </div>

                  {/* Row 2: Player picker */}
                  {matchPlayers ? (
                    <PlayerPicker
                      label={event.type === 'substitution' ? 'Player Off' : 'Player'}
                      players={teamPlayers}
                      value={event.playerId}
                      onChange={(id, name) => updateEvent(i, { playerId: id, playerName: name })}
                    />
                  ) : (
                    <input className="input text-xs w-full" placeholder="Player name (manual)"
                      value={event.playerName}
                      onChange={e => updateEvent(i, { playerName: e.target.value, playerId: '' })} />
                  )}

                  {/* Row 3: Assist (for goals) or Player On (for subs) */}
                  {needsAssist(event.type) && (
                    matchPlayers ? (
                      <PlayerPicker
                        label="Assist (optional)"
                        players={teamPlayers}
                        value={event.secondaryPlayerId ?? ''}
                        onChange={(id, name) => updateEvent(i, { secondaryPlayerId: id, secondaryPlayerName: name })}
                        placeholder="No assist / select assister..."
                      />
                    ) : (
                      <input className="input text-xs w-full" placeholder="Assist player (optional)"
                        value={event.secondaryPlayerName ?? ''}
                        onChange={e => updateEvent(i, { secondaryPlayerName: e.target.value })} />
                    )
                  )}
                  {needsOff(event.type) && (
                    matchPlayers ? (
                      <PlayerPicker
                        label="Player On"
                        players={teamPlayers}
                        value={event.secondaryPlayerId ?? ''}
                        onChange={(id, name) => updateEvent(i, { secondaryPlayerId: id, secondaryPlayerName: name })}
                        placeholder="Select player coming on..."
                      />
                    ) : (
                      <input className="input text-xs w-full" placeholder="Player on (name)"
                        value={event.secondaryPlayerName ?? ''}
                        onChange={e => updateEvent(i, { secondaryPlayerName: e.target.value })} />
                    )
                  )}

                  {/* Remove */}
                  <div className="flex justify-end">
                    <button type="button" onClick={() => removeEvent(i)} className="text-[10px] text-ember-400 hover:text-ember-300 flex items-center gap-1 transition-colors">
                      <X className="w-3 h-3" /> Remove event
                    </button>
                  </div>
                </div>
              );
            })}
            {events.length === 0 && (
              <p className="text-xs text-slate-600 text-center py-4">No events added — click "Add Event" to log goals, cards, etc.</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input label="Referee" placeholder="Referee name" {...register('referee')} />
          <Input label="Attendance" type="number" min={0} placeholder="0" {...register('attendance', { valueAsNumber: true })} />
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="submit" isLoading={isLoading} className="flex-1">Save Result</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Fixtures Page ────────────────────────────────────────────────────────────

export const FixturesPage: React.FC<{
  embeddedTournamentId?: string;
  embeddedTournamentSlug?: string;
}> = ({ embeddedTournamentId, embeddedTournamentSlug }) => {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [showGenModal, setShowGenModal] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  // Unfiltered full list — used ONLY for resolveButtons, not display
  const [allMatches, setAllMatches] = useState<Match[]>([]);
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';
  const canScore = isAdmin || user?.role === 'scorer';
  const [resolvingStage, setResolvingStage] = useState<string | null>(null);

  const selectedTournament = embeddedTournamentId || activeTournament?._id || '';
  const selectedSlug = embeddedTournamentSlug || activeTournament?.slug;

  const stageOrder = ['group_stage', 'round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final'];

  const resolveButtons = React.useMemo(() => {
    if (!isAdmin || !selectedTournament || allMatches.length === 0) return [];
    const buttons: { stage: string; label: string }[] = [];
    const byStage: Record<string, Match[]> = {};
    for (const m of allMatches) {
      if (!byStage[m.stage]) byStage[m.stage] = [];
      byStage[m.stage].push(m);
    }
    for (const stage of stageOrder) {
      const stageMatches = byStage[stage] || [];
      if (stageMatches.length === 0) continue;
      const hasTBD = stageMatches.some(m => {
        try { const n = JSON.parse((m as any).notes || '{}'); return n.tbd === true && !n.resolved; } catch { return false; }
      });
      if (!hasTBD) continue;
      const stageIdx = stageOrder.indexOf(stage);
      let prerequisiteMet = true;
      for (let i = stageIdx - 1; i >= 0; i--) {
        const candidateMatches = byStage[stageOrder[i]] || [];
        const realMatches = candidateMatches.filter(m => {
          try { return JSON.parse((m as any).notes || '{}').tbd !== true; } catch { return true; }
        });
        if (realMatches.length > 0) {
          prerequisiteMet = realMatches.every(m => m.status === 'completed');
          break;
        }
      }
      if (!prerequisiteMet) continue;
      buttons.push({ stage, label: `Resolve ${stageLabel[stage] || stage}` });
    }
    return buttons;
  }, [allMatches, isAdmin, selectedTournament]);

  const handleResolveTBD = async (stage: string) => {
    setResolvingStage(stage);
    try {
      await fixtureApi.resolveTBD(selectedTournament, stage);
      toast.success(`${stageLabel[stage] || stage} brackets resolved!`);
      loadAll();
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to resolve brackets');
    } finally {
      setResolvingStage(null);
    }
  };

  const load = useCallback(() => {
    if (!selectedTournament) return;
    setLoading(true);
    fixtureApi.listByTournament(selectedTournament, {
      status: filterStatus || undefined,
      stage: filterStage || undefined,
      page, limit: 40,
    }).then((r: any) => {
      // Extract the matches array from the object wrapper safely
      const matchData = r.data.data?.matches || [];
      setMatches(Array.isArray(matchData) ? matchData : []);
      
      // Pull total from the data wrapper or fallback to response root metadata
      setTotal(r.data.data?.total || r.data.total || 0);
    }).catch(() => {
      setMatches([]); 
    }).finally(() => setLoading(false));
  }, [selectedTournament, filterStatus, filterStage, page]);

  const loadAll = useCallback(() => {
    if (!selectedTournament) { setAllMatches([]); return; }
    fixtureApi.listByTournament(selectedTournament, { limit: 500 })
      .then((r: any) => {
        // Fix here as well for the aggregate list
        const matchData = r.data.data?.matches || [];
        setAllMatches(Array.isArray(matchData) ? matchData : []);
      })
      .catch(() => setAllMatches([]));
  }, [selectedTournament]);
  
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadAll(); }, [loadAll]);

  const grouped = Array.isArray(matches) 
    ? matches.reduce<Record<string, Match[]>>((acc, m) => {
        const day = format(new Date(m.scheduledAt), 'yyyy-MM-dd');
        if (!acc[day]) acc[day] = [];
        acc[day].push(m);
        return acc;
      }, {})
    : {};

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {embeddedTournamentId ? (
          <p className="text-sm text-slate-400">{total} fixture{total !== 1 ? 's' : ''}</p>
        ) : (
          <div>
            <p className="section-title mb-1">Competition</p>
            <h1 className="font-display font-black text-white text-3xl uppercase">Fixtures</h1>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {isAdmin && selectedTournament && resolveButtons.map(btn => (
            <Button
              key={btn.stage}
              size="sm"
              variant="secondary"
              isLoading={resolvingStage === btn.stage}
              onClick={() => handleResolveTBD(btn.stage)}
              className="w-full sm:w-auto text-xs"
            >
              {btn.label}
            </Button>
          ))}
          {isAdmin && selectedTournament && (
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setShowGenModal(true)} className="w-full sm:w-auto text-xs">
              Generate Fixtures
            </Button>
          )}
        </div>
      </div>

      <Card className="p-3 flex flex-col gap-3">
        {!selectedTournament && (
          <div className="w-full bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <p className="text-sm text-amber-400">Open a tournament from <Link to="/app/tournaments" className="underline font-bold">Tournaments</Link> to manage its fixtures.</p>
          </div>
        )}
        
        {/* Optimized Filters Container */}
        <div className="flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap w-full">
          <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto sm:items-center sm:gap-3">
            <select 
              className="input text-xs h-9 bg-pitch-800 border-white/10 w-full sm:w-36 py-1 px-2.5 rounded-lg text-white" 
              value={filterStatus} 
              onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
            >
              <option value="">All Statuses</option>
              {['scheduled', 'live', 'completed', 'postponed', 'cancelled'].map(s => (
                <option key={s} value={s} className="capitalize">{s}</option>
              ))}
            </select>
            
            <select 
              className="input text-xs h-9 bg-pitch-800 border-white/10 w-full sm:w-44 py-1 px-2.5 rounded-lg text-white" 
              value={filterStage} 
              onChange={e => { setFilterStage(e.target.value); setPage(1); }}
            >
              <option value="">All Stages</option>
              {Object.entries(stageLabel).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          
          {total > 0 && (
            <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap hidden sm:inline">
              Showing {matches.length} of {total} fixtures
            </span>
          )}
        </div>
      </Card>

      {matches.some(m => m.status === 'live') && (
        <div className="bg-ember-400/10 border border-ember-400/30 rounded-2xl p-3 flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-ember-400 animate-pulse" />
          <span className="text-sm text-ember-400 font-semibold">{matches.filter(m => m.status === 'live').length} match(es) live right now</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3"><Skeleton className="h-32" count={5} /></div>
      ) : matches.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="w-10 h-10 text-slate-500" />}
          title="No fixtures found"
          description={selectedTournament ? 'No matches for selected filters' : 'Set an active tournament to manage fixtures'}
          action={isAdmin && selectedTournament ? <Button onClick={() => setShowGenModal(true)}>Generate Fixtures</Button> : undefined}
        />
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).sort(([a], [b]) => new Date(a).getTime() - new Date(b).getTime()).map(([date, dayMatches]) => (
            <div key={date}>
              <div className="flex items-center gap-3 mb-3">
                <div className={clsx('px-3 py-1 rounded-full text-xs font-bold',
                  isToday(new Date(date)) ? 'bg-volt-400 text-pitch-900' : isPast(new Date(date)) ? 'bg-pitch-700 text-slate-400' : 'bg-pitch-700 text-slate-300'
                )}>
                  {isToday(new Date(date)) ? 'TODAY' : format(new Date(date), 'EEE, MMM d')}
                </div>
                <div className="flex-1 h-px bg-white/5" />
                <span className="text-xs text-slate-600">{dayMatches.length} match{dayMatches.length !== 1 ? 'es' : ''}</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {dayMatches.map(m => {
                  const hMid = (m.homeTeamId as any)?.managerId?._id || (m.homeTeamId as any)?.managerId;
                  const aMid = (m.awayTeamId as any)?.managerId?._id || (m.awayTeamId as any)?.managerId;
                  const canHome = m.status !== 'cancelled' && m.status !== 'walkover' && (isAdmin || (user?.role === 'manager' && hMid === user?._id));
                  const canAway = m.status !== 'cancelled' && m.status !== 'walkover' && (isAdmin || (user?.role === 'manager' && aMid === user?._id));
                  return (
                    <MatchCard
                      key={m._id}
                      match={m}
                      isAdmin={canScore}
                      canEditHomeLineup={canHome}
                      canEditAwayLineup={canAway}
                      tournamentSlug={selectedSlug}
                      onUpdate={() => { load(); loadAll(); }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {total > 40 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>← Prev</Button>
          <span className="text-sm text-slate-400">Page {page} of {Math.ceil(total / 40)}</span>
          <Button variant="secondary" size="sm" disabled={page >= Math.ceil(total / 40)} onClick={() => setPage(p => p + 1)}>Next →</Button>
        </div>
      )}

      <GenerateFixturesModal
        isOpen={showGenModal}
        onClose={() => setShowGenModal(false)}
        selectedTournamentId={selectedTournament}
        onGenerated={() => { load(); loadAll(); }}
      />
    </div>
  );
};

// ─── Generate Fixtures Modal (group-stage + league + knockout + TBD) ──────────

type GenMode = 'group-stage' | 'league' | 'knockout' | 'tbd';

const GenerateFixturesModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  selectedTournamentId: string;
  onGenerated: () => void;
}> = ({ isOpen, onClose, selectedTournamentId, onGenerated }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [tournamentId, setTournamentId] = useState(selectedTournamentId);
  const [startDate, setStartDate] = useState('');
  const [venue, setVenue] = useState('');
  const [genMode, setGenMode] = useState<GenMode>('group-stage');
  const [teams, setTeams] = useState<any[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [tournamentMeta, setTournamentMeta] = useState<any>(null);
  const [existingMatches, setExistingMatches] = useState<any[]>([]);
  const [forceRegenerate, setForceRegenerate] = useState(false);

  // Knockout — direct team selection
  const [knockoutStage, setKnockoutStage] = useState('semi_final');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);

  // TBD slots
  const [tbdStage, setTbdStage] = useState('semi_final');
  const [tbdSlots, setTbdSlots] = useState<Array<{
    homeSlotDesc: string; awaySlotDesc: string;
    homeGroupId: string; homeRank: number;
    awayGroupId: string; awayRank: number;
    homeSourceMatchId?: string; awaySourceMatchId?: string;
    homeSourceOutcome?: 'winner' | 'loser'; awaySourceOutcome?: 'winner' | 'loser';
  }>>([
    { homeSlotDesc: 'Group A Winner', awaySlotDesc: 'Group B Runner-up', homeGroupId: 'group_0', homeRank: 1, awayGroupId: 'group_1', awayRank: 2 },
    { homeSlotDesc: 'Group B Winner', awaySlotDesc: 'Group A Runner-up', homeGroupId: 'group_1', homeRank: 1, awayGroupId: 'group_0', awayRank: 2 },
  ]);

  useEffect(() => { setTournamentId(selectedTournamentId); }, [selectedTournamentId]);

  useEffect(() => {
    if (!tournamentId || !isOpen) { setTeams([]); setTournamentMeta(null); setExistingMatches([]); return; }
    setTeamsLoading(true);
    Promise.all([
      teamApi.listByTournament(tournamentId),
      tournamentApi.getById(tournamentId).catch(() => ({ data: { data: null } })),
      fixtureApi.listByTournament(tournamentId, { limit: 200 }).catch(() => ({ data: { data: [] } })),
    ])
      .then(([teamRes, tRes, fRes]: any[]) => {
        const list = teamRes.data.data || [];
        const tMeta = tRes.data.data;
        const mRaw = fRes.data.data;
        const mList = Array.isArray(mRaw) ? mRaw : (mRaw?.matches || []);
        setTeams(list);
        setTournamentMeta(tMeta);
        setExistingMatches(mList);

        // Auto-pick the best generation mode for the tournament's format
        const fmt = tMeta?.format;
        if (fmt === 'round_robin' || fmt === 'franchise_league') setGenMode('league');
        else if (fmt === 'knockout') setGenMode('knockout');
        else setGenMode('group-stage');

        // Auto-pick the right knockout stage based on team count
        const cCount = list.filter((t: any) => t.isConfirmed).length;
        const effCount = cCount >= 2 ? cCount : list.length;
        if (effCount <= 2) setKnockoutStage('final');
        else if (effCount <= 4) setKnockoutStage('semi_final');
        else if (effCount <= 8) setKnockoutStage('quarter_final');
        else if (effCount <= 16) setKnockoutStage('round_of_16');
        else setKnockoutStage('round_of_32');
      })
      .catch(() => { setTeams([]); setTournamentMeta(null); setExistingMatches([]); })
      .finally(() => setTeamsLoading(false));
  }, [tournamentId, isOpen]);

  const confirmedTeams = teams.filter((t: any) => t.isConfirmed);
  const effectiveTeams = confirmedTeams.length >= 2 ? confirmedTeams : teams;

  const toggleTeam = (id: string) => {
    setSelectedTeamIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  // Reset slots when tbdStage changes so defaults match the stage
  useEffect(() => {
    if (tbdStage === 'final') {
      const semis = existingMatches.filter((m: any) => m.stage === 'semi_final');
      setTbdSlots([{
        homeSlotDesc: 'Semi Final 1 Winner', awaySlotDesc: 'Semi Final 2 Winner',
        homeGroupId: '', homeRank: 1, awayGroupId: '', awayRank: 1,
        homeSourceMatchId: semis[0]?._id || '', awaySourceMatchId: semis[1]?._id || '',
        homeSourceOutcome: 'winner', awaySourceOutcome: 'winner',
      }]);
    } else if (tbdStage === 'third_place') {
      const semis = existingMatches.filter((m: any) => m.stage === 'semi_final');
      setTbdSlots([{
        homeSlotDesc: 'Semi Final 1 Loser', awaySlotDesc: 'Semi Final 2 Loser',
        homeGroupId: '', homeRank: 1, awayGroupId: '', awayRank: 1,
        homeSourceMatchId: semis[0]?._id || '', awaySourceMatchId: semis[1]?._id || '',
        homeSourceOutcome: 'loser', awaySourceOutcome: 'loser',
      }]);
    } else if (tbdStage === 'semi_final') {
      setTbdSlots([
        { homeSlotDesc: 'Group A Winner', awaySlotDesc: 'Group B Runner-up', homeGroupId: 'group_0', homeRank: 1, awayGroupId: 'group_1', awayRank: 2 },
        { homeSlotDesc: 'Group B Winner', awaySlotDesc: 'Group A Runner-up', homeGroupId: 'group_1', homeRank: 1, awayGroupId: 'group_0', awayRank: 2 },
      ]);
    } else {
      setTbdSlots([{ homeSlotDesc: '', awaySlotDesc: '', homeGroupId: 'group_0', homeRank: 1, awayGroupId: 'group_1', awayRank: 2 }]);
    }
  }, [tbdStage, existingMatches]);

  const addTBDSlot = () => setTbdSlots(prev => [...prev, {
    homeSlotDesc: '', awaySlotDesc: '', homeGroupId: 'group_0', homeRank: 1, awayGroupId: 'group_1', awayRank: 2,
    homeSourceMatchId: '', awaySourceMatchId: '',
  }]);

  const updateTBDSlot = (i: number, patch: Partial<typeof tbdSlots[0]>) => {
    setTbdSlots(prev => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s));
  };

  const handleGenerate = async () => {
    if (!tournamentId || !startDate) { toast.error('Tournament and start date required'); return; }
    setIsLoading(true);
    try {
      let res: any;

      if (genMode === 'group-stage') {
        if (effectiveTeams.length < 2) { toast.error('Need at least 2 teams'); setIsLoading(false); return; }
        res = await fixtureApi.generateGroupStage({
          tournamentId,
          startDate: new Date(startDate).toISOString(),
          defaultVenue: venue,
          force: forceRegenerate,
        });
      } else if (genMode === 'league') {
        if (effectiveTeams.length < 2) { toast.error('Need at least 2 teams'); setIsLoading(false); return; }
        res = await fixtureApi.generateLeague({
          tournamentId,
          startDate: new Date(startDate).toISOString(),
          defaultVenue: venue,
          force: forceRegenerate,
        });
      } else if (genMode === 'knockout') {
        if (selectedTeamIds.length < 2) { toast.error('Select at least 2 teams'); setIsLoading(false); return; }
        res = await fixtureApi.generateKnockout({
          tournamentId,
          stage: knockoutStage,
          startDate: new Date(startDate).toISOString(),
          defaultVenue: venue,
          teamIds: selectedTeamIds,
          force: forceRegenerate,
        });
      } else if (genMode === 'tbd') {
        if (tbdSlots.length === 0) { toast.error('Add at least one TBD slot'); setIsLoading(false); return; }
        res = await fixtureApi.generateTBD({
          tournamentId,
          stage: tbdStage,
          startDate: new Date(startDate).toISOString(),
          defaultVenue: venue,
          slots: tbdSlots,
        });
      }

      toast.success(`${res?.data?.data?.length ?? '?'} fixtures generated!`);
      onGenerated();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to generate fixtures');
    } finally {
      setIsLoading(false);
    }
  };

  const modes: { key: GenMode; label: string; icon: React.ReactNode }[] = [
    { key: 'group-stage', label: 'Group Stage', icon: <Grid3X3 className="w-4 h-4" /> },
    { key: 'league', label: 'League', icon: <CircleDot className="w-4 h-4" /> },
    { key: 'knockout', label: 'Knockout', icon: <Swords className="w-4 h-4" /> },
    { key: 'tbd', label: 'TBD Bracket', icon: <HelpCircle className="w-4 h-4" /> },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate Fixtures" size="lg">
      <div className="space-y-4">

        {/* Mode tabs */}
        <div className="grid grid-cols-4 gap-2">
          {modes.map(m => (
            <button key={m.key} type="button" onClick={() => setGenMode(m.key)}
              className={clsx('py-2.5 rounded-xl border text-xs font-semibold transition-all flex flex-col items-center gap-1',
                genMode === m.key
                  ? 'border-volt-400/50 bg-volt-400/10 text-volt-400'
                  : 'border-white/10 text-slate-400 hover:border-white/20'
              )}>
              <span className="text-base">{m.icon}</span>
              {m.label}
            </button>
          ))}
        </div>

        {/* Mode description */}
        <div className="text-xs text-slate-500 bg-pitch-800 rounded-lg px-3 py-2">
          {genMode === 'group-stage' && 'Round-robin within each group. All confirmed teams are auto-split into groups based on tournament configuration.'}
          {genMode === 'league' && 'All teams play each other once (or twice for home-and-away). Points table determines champion.'}
          {genMode === 'knockout' && 'Single-elimination. Select which teams participate and their pairing order. The selected teams are paired in order (1st vs 2nd, 3rd vs 4th, etc).'}
          {genMode === 'tbd' && (tbdStage === 'final'
            ? 'Final bracket placeholder. Paste the two semi-final match IDs — winners auto-fill when you click "Resolve Final" after both semis complete.'
            : 'Create knockout placeholders when participants aren\'t known yet. For semi-finals: set group rank sources. Teams auto-fill when "Resolve Semi Final" appears after group stage completes.'
          )}
        </div>

        {/* Knockout team selector */}
        {genMode === 'knockout' && (
          <div className="space-y-3">
            <Select
              label="Stage"
              options={Object.entries(stageLabel).filter(([k]) => k !== 'group_stage' && k !== 'league').map(([k, v]) => ({ value: k, label: v }))}
              value={knockoutStage}
              onChange={(e: any) => setKnockoutStage(e.target.value)}
            />
            <div>
              <p className="label mb-2">Select & Order Teams (pair order: 1-2, 3-4…)</p>
              {teamsLoading ? (
                <div className="h-8 animate-pulse bg-pitch-700 rounded-lg" />
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                  {effectiveTeams.map((t: any) => (
                    <button key={t._id} type="button" onClick={() => toggleTeam(t._id)}
                      className={clsx('text-left px-3 py-2 rounded-lg border text-xs transition-all',
                        selectedTeamIds.includes(t._id)
                          ? 'border-volt-400/50 bg-volt-400/10 text-volt-400'
                          : 'border-white/10 text-slate-400 hover:border-white/20'
                      )}>
                      {selectedTeamIds.includes(t._id) && (
                        <span className="font-mono text-[10px] mr-1">{selectedTeamIds.indexOf(t._id) + 1}.</span>
                      )}
                      {t.name}
                    </button>
                  ))}
                </div>
              )}
              {selectedTeamIds.length > 0 && (
                <p className="text-[10px] text-slate-500 mt-1.5">
                  {selectedTeamIds.length} team(s) selected → {Math.floor(selectedTeamIds.length / 2)} match(es)
                </p>
              )}
            </div>
          </div>
        )}

        {/* TBD slot builder */}
        {genMode === 'tbd' && (
          <div className="space-y-3">
            <Select
              label="Stage"
              options={Object.entries(stageLabel).filter(([k]) => k !== 'group_stage' && k !== 'league').map(([k, v]) => ({ value: k, label: v }))}
              value={tbdStage}
              onChange={(e: any) => setTbdStage(e.target.value)}
            />
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="label">Bracket Slots</p>
                <button type="button" onClick={addTBDSlot} className="text-xs text-volt-400 hover:underline">+ Add slot</button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {tbdSlots.map((slot, i) => (
                  <div key={i} className="bg-pitch-800 rounded-xl p-3 space-y-2 border border-white/5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-[10px] text-slate-500 mb-1">Home slot label</p>
                        <input className="input text-xs w-full" placeholder="e.g. Group A Winner"
                          value={slot.homeSlotDesc}
                          onChange={e => updateTBDSlot(i, { homeSlotDesc: e.target.value })} />
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500 mb-1">Away slot label</p>
                        <input className="input text-xs w-full" placeholder="e.g. Group B Runner-up"
                          value={slot.awaySlotDesc}
                          onChange={e => updateTBDSlot(i, { awaySlotDesc: e.target.value })} />
                      </div>
                    </div>
                    {(tbdStage === 'final' || tbdStage === 'third_place') ? (() => {
                      const sourceMatches = existingMatches.filter((m: any) => m.stage === 'semi_final');
                      const describeMatch = (m: any, idx: number) => {
                        const home = m.homeTeamId?.name || m.homeTBDLabel || 'TBD';
                        const away = m.awayTeamId?.name || m.awayTBDLabel || 'TBD';
                        return `SF${idx + 1}: ${home} vs ${away}`;
                      };
                      return (
                        <div className="bg-amber-400/5 border border-amber-400/20 rounded-lg px-3 py-2">
                          <p className="text-[10px] text-amber-400 mb-2">
                            {tbdStage === 'final'
                              ? 'Pick the two semi-final matches — winners auto-fill when you click "Resolve Final".'
                              : 'Pick the two semi-final matches — losers auto-fill when you click "Resolve Third Place".'}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <p className="text-[10px] text-slate-500 mb-1">Home source match</p>
                              <select
                                className="input text-xs w-full"
                                value={slot.homeSourceMatchId || ''}
                                onChange={e => updateTBDSlot(i, { homeSourceMatchId: e.target.value, homeSourceOutcome: tbdStage === 'third_place' ? 'loser' : 'winner' })}
                              >
                                <option value="">Select Semi Final...</option>
                                {sourceMatches.map((m: any, idx: number) => (
                                  <option key={m._id} value={m._id}>{describeMatch(m, idx)}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-500 mb-1">Away source match</p>
                              <select
                                className="input text-xs w-full"
                                value={slot.awaySourceMatchId || ''}
                                onChange={e => updateTBDSlot(i, { awaySourceMatchId: e.target.value, awaySourceOutcome: tbdStage === 'third_place' ? 'loser' : 'winner' })}
                              >
                                <option value="">Select Semi Final...</option>
                                {sourceMatches.map((m: any, idx: number) => (
                                  <option key={m._id} value={m._id}>{describeMatch(m, idx)}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                          {sourceMatches.length === 0 && (
                            <p className="text-[10px] text-ember-400 mt-2">Generate Semi Final matches first so they appear here.</p>
                          )}
                        </div>
                      );
                    })() : (
                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <p className="text-[10px] text-slate-500 mb-1">Home group</p>
                          <input className="input text-xs w-full" placeholder="group_0"
                            value={slot.homeGroupId}
                            onChange={e => updateTBDSlot(i, { homeGroupId: e.target.value })} />
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 mb-1">Home rank</p>
                          <input type="number" min={1} className="input text-xs w-full"
                            value={slot.homeRank}
                            onChange={e => updateTBDSlot(i, { homeRank: Number(e.target.value) })} />
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 mb-1">Away group</p>
                          <input className="input text-xs w-full" placeholder="group_1"
                            value={slot.awayGroupId}
                            onChange={e => updateTBDSlot(i, { awayGroupId: e.target.value })} />
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500 mb-1">Away rank</p>
                          <input type="number" min={1} className="input text-xs w-full"
                            value={slot.awayRank}
                            onChange={e => updateTBDSlot(i, { awayRank: Number(e.target.value) })} />
                        </div>
                      </div>
                    )}
                    {tbdSlots.length > 1 && (
                      <button type="button" onClick={() => setTbdSlots(prev => prev.filter((_, idx) => idx !== i))}
                        className="text-[10px] text-ember-400 hover:text-ember-300">Remove slot</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Teams preview (non-knockout modes) */}
        {(genMode === 'group-stage' || genMode === 'league') && tournamentId && (
          <div className="bg-pitch-800 rounded-xl p-3">
            <p className="text-xs font-semibold text-slate-400 mb-2">
              Teams {teamsLoading ? '(loading...)' : `(${effectiveTeams.length})`}
            </p>
            {teamsLoading ? <div className="h-8 animate-pulse bg-pitch-700 rounded" /> :
              effectiveTeams.length === 0 ? <p className="text-xs text-ember-400">No teams found</p> : (
                <div className="flex flex-wrap gap-1.5">
                  {effectiveTeams.map((t: any) => (
                    <span key={t._id} className="text-[10px] font-semibold bg-pitch-700 text-slate-300 px-2 py-0.5 rounded-full border border-white/10">
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
          </div>
        )}

        {/* Group config warning if missing */}
        {genMode === 'group-stage' && tournamentMeta && !tournamentMeta.groupConfig?.numberOfGroups && (
          <div className="bg-ember-400/10 border border-ember-400/30 rounded-xl p-3 text-xs text-ember-300">
            This tournament does not have a group configuration yet.{' '}
            <Link to={`/app/tournaments/${tournamentId}/edit`} onClick={onClose} className="underline font-bold text-white">
              Edit Tournament
            </Link>{' '}
            to set Number of Groups first.
          </div>
        )}

        {/* Group config summary */}
        {genMode === 'group-stage' && tournamentMeta?.groupConfig?.numberOfGroups > 0 && (
          <div className="bg-volt-400/5 border border-volt-400/20 rounded-xl p-3 text-xs text-slate-300">
            Splitting <strong>{effectiveTeams.length}</strong> teams across{' '}
            <strong>{tournamentMeta.groupConfig.numberOfGroups}</strong> group(s)
            {tournamentMeta.groupConfig.twoLegs ? ' · 2 legs' : ' · 1 leg'}
            {effectiveTeams.length < tournamentMeta.groupConfig.numberOfGroups * 2 && (
              <span className="text-ember-400 block mt-1">
                Need at least {tournamentMeta.groupConfig.numberOfGroups * 2} teams (2 per group).
              </span>
            )}
          </div>
        )}

        <Input label="Start Date" type="date" value={startDate} onChange={(e: any) => setStartDate(e.target.value)} />
        <Input label="Default Venue" placeholder="Stadium name (optional)" value={venue} onChange={(e: any) => setVenue(e.target.value)} />

        {genMode !== 'tbd' && (
          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={forceRegenerate}
              onChange={(e) => setForceRegenerate(e.target.checked)}
              className="accent-volt-400"
            />
            Replace existing scheduled fixtures for this stage (blocked if any match already started/completed)
          </label>
        )}

        <div className="flex gap-3 pt-2">
          <Button className="flex-1" isLoading={isLoading} onClick={handleGenerate}>
            Generate Fixtures
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
};

// ─── Public QR Registration Page ─────────────────────────────────────────────

export const PublicRegistrationPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [regNumber, setRegNumber] = useState('');

  useEffect(() => {
    if (!slug) return;
    tournamentApi.getBySlug(slug).then((r: any) => setTournament(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }, [slug]);

  const regSchema = z.object({
    firstName: z.string().min(2),
    lastName: z.string().min(2),
    dateOfBirth: z.string().min(1),
    position: z.enum(['goalkeeper', 'defender', 'midfielder', 'forward', 'all_rounder', 'GK', 'CB', 'RB', 'LB', 'RWB', 'LWB', 'DMF', 'CMF', 'AMF', 'RMF', 'LMF', 'CF', 'SS', 'RWF', 'LWF']),
    category: z.enum(['A', 'B', 'C', 'D', 'icon', 'emerging']).default('C'),
    basePrice: z.number().min(0),
    nationality: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
  });

  type RegForm = z.infer<typeof regSchema>;
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegForm>({
    resolver: zodResolver(regSchema),
    defaultValues: { category: 'C', basePrice: 10000 },
  });

  const onSubmit = async (data: RegForm) => {
    try {
      const res = await playerApi.registerViaQR(slug!, data as any);
      setRegNumber(res.data.data.registrationNumber);
      setSubmitted(true);
      toast.success('Registration successful!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Registration failed');
    }
  };

  if (loading) return <div className="min-h-screen bg-pitch-900 flex items-center justify-center"><div className="w-8 h-8 border-2 border-volt-400/30 border-t-volt-400 rounded-full animate-spin" /></div>;
  if (!tournament) return <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4"><div className="text-center"><p className="text-xl text-white">Tournament not found</p></div></div>;

  return (
    <div className="min-h-screen bg-pitch-900 py-8 px-4">
      <div className="max-w-lg mx-auto">
        <div className="text-center mb-8">
          {tournament.logo && <img src={tournament.logo} className="w-20 h-20 rounded-2xl mx-auto mb-4 object-contain bg-white/5 p-2" />}
          <p className="text-slate-500 text-sm uppercase tracking-widest mb-1">Player Registration</p>
          <h1 className="font-display font-black text-white text-3xl uppercase">{tournament.name}</h1>
          <div className="flex items-center justify-center gap-3 mt-2">
            <Badge variant="blue">{tournament.format.replace('_', ' ')}</Badge>
            <span className="text-xs text-slate-500">Reg. deadline: {format(new Date(tournament.registrationDeadline), 'MMM d, yyyy')}</span>
          </div>
        </div>

        {submitted ? (
          <Card className="p-8 text-center">
            <div className="w-16 h-16 bg-field-400/10 rounded-full flex items-center justify-center mx-auto mb-4"><CheckCircle2 className="w-8 h-8 text-field-400" /></div>
            <h2 className="font-display font-black text-white text-2xl uppercase mb-2">Registered!</h2>
            <p className="text-slate-400 mb-4">Your registration number:</p>
            <div className="bg-pitch-800 border border-white/10 rounded-xl px-6 py-4 font-mono text-lg text-volt-400 font-bold mb-4">{regNumber}</div>
            <p className="text-xs text-slate-500">Save this number — you'll need it for check-ins and identification</p>
          </Card>
        ) : (
          <Card className="p-6">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input label="First Name" placeholder="John" error={errors.firstName?.message} {...register('firstName')} />
                <Input label="Last Name" placeholder="Doe" error={errors.lastName?.message} {...register('lastName')} />
              </div>
              <Input label="Date of Birth" type="date" error={errors.dateOfBirth?.message} {...register('dateOfBirth')} />
              <div className="grid grid-cols-2 gap-4">
                <Select label="Position" options={[
                  { value: 'goalkeeper', label: 'Goalkeeper' },
                  { value: 'defender', label: 'Defender' },
                  { value: 'midfielder', label: 'Midfielder' },
                  { value: 'forward', label: 'Forward' },
                  { value: 'all_rounder', label: 'All Rounder' },
                  { value: 'GK', label: 'Goalkeeper (GK)' }, { value: 'CB', label: 'Centre Back (CB)' },
                  { value: 'RB', label: 'Right Back (RB)' }, { value: 'LB', label: 'Left Back (LB)' },
                  { value: 'DMF', label: 'Def. Mid (DMF)' }, { value: 'CMF', label: 'Central Mid (CMF)' },
                  { value: 'AMF', label: 'Attack. Mid (AMF)' }, { value: 'RWF', label: 'Right Wing (RWF)' },
                  { value: 'LWF', label: 'Left Wing (LWF)' }, { value: 'CF', label: 'Centre Fwd (CF)' },
                ]} error={errors.position?.message} {...register('position')} />
                <Select label="Category" options={[
                  { value: 'icon', label: 'Icon' }, { value: 'A', label: 'Category A' },
                  { value: 'B', label: 'Category B' }, { value: 'C', label: 'Category C' },
                  { value: 'D', label: 'Category D' }, { value: 'emerging', label: 'Emerging' },
                ]} {...register('category')} />
              </div>
              <Input label="Base Price (₹)" type="number" min={0} error={errors.basePrice?.message} {...register('basePrice', { valueAsNumber: true })} />
              <Input label="Nationality" placeholder="e.g. Indian" {...register('nationality')} />
              <Input label="Email (for confirmation)" type="email" placeholder="you@email.com" {...register('email')} />
              <Input label="Phone" type="tel" placeholder="+91 9876543210" {...register('phone')} />
              <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>Complete Registration</Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
};