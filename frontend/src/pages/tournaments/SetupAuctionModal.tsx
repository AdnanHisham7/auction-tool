import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { X, Plus, Trash2, Users, DollarSign, Clock, Zap } from 'lucide-react';
import { Modal, Button, Input, Select, Badge, Spinner, BadgeVariant } from '../../components/ui';
import { auctionApi, playerApi, teamApi } from '../../services/api';
import { RootState } from '../../store';
import { toast } from 'sonner';

interface ManagerBudget {
  managerId: string;
  teamId: string;
  teamName: string;
  managerName: string;
  budget: number;
}

interface SetupAuctionModalProps {
  isOpen: boolean;
  onClose: () => void;
  tournamentId: string;
  tournamentName: string;
  onSuccess: (auctionId: string) => void;
}

export const SetupAuctionModal: React.FC<SetupAuctionModalProps> = ({
  isOpen,
  onClose,
  tournamentId,
  tournamentName,
  onSuccess,
}) => {
  const { user } = useSelector((s: RootState) => s.auth);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Data
  const [eligiblePlayers, setEligiblePlayers] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [managerBudgets, setManagerBudgets] = useState<ManagerBudget[]>([]);

  // Configuration
  const [config, setConfig] = useState({
    baseBidIncrement: 1000,
    countdownDuration: 30,
    maxPlayersPerManager: 15,
    minPlayersPerManager: 11,
    autoAdvance: true,
    unsoldReturnToPool: false,
    categoryLimits: {} as Record<string, number>,
  });

  // Load eligible players and registered teams
  useEffect(() => {
    if (!isOpen || !tournamentId) return;

    const fetchData = async () => {
      setLoading(true);
      try {
        const [playersRes, teamsRes] = await Promise.all([
          playerApi.getEligible(tournamentId),
          teamApi.listByTournament(tournamentId),
        ]);

        const players = playersRes.data.data || [];
        const teamsList = teamsRes.data.data || [];

        setEligiblePlayers(players);
        setTeams(teamsList);

        // Default: select all eligible players
        setSelectedPlayerIds(players.map((p: any) => p._id));

        // Default budgets: assign 5,00,000 INR per team (or whatever logic you prefer)
        const budgets: ManagerBudget[] = teamsList.map((team: any) => ({
          managerId: team.managerId?._id || team.managerId,
          teamId: team._id,
          teamName: team.name,
          managerName: team.managerId?.firstName 
            ? `${team.managerId.firstName} ${team.managerId.lastName}` 
            : 'Unknown',
          budget: 500000, // 5 lakhs default
        }));
        setManagerBudgets(budgets);
      } catch (err) {
        toast.error('Failed to load tournament data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [isOpen, tournamentId]);

  const handlePlayerToggle = (playerId: string) => {
    setSelectedPlayerIds(prev =>
      prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]
    );
  };

  const updateBudget = (teamId: string, newBudget: number) => {
    setManagerBudgets(prev =>
      prev.map(b => (b.teamId === teamId ? { ...b, budget: newBudget } : b))
    );
  };

  const handleSubmit = async () => {
    if (selectedPlayerIds.length === 0) {
      toast.error('Select at least one player for the auction');
      return;
    }
    if (managerBudgets.some(b => b.budget <= 0)) {
      toast.error('All manager budgets must be positive');
      return;
    }

    // Validate min players vs team count
    const teamCount = managerBudgets.length;
    const minRequired = teamCount * config.minPlayersPerManager;
    if (selectedPlayerIds.length < minRequired) {
      toast.error(
        `Not enough players selected. With ${teamCount} teams × ${config.minPlayersPerManager} min players = ${minRequired} needed. You selected ${selectedPlayerIds.length}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        tournamentId,
        name: `${tournamentName} Auction`,
        playerIds: selectedPlayerIds,
        managerBudgets: managerBudgets.map(b => ({
          managerId: b.managerId,
          teamId: b.teamId,
          budget: b.budget,
        })),
        config: {
          baseBidIncrement: config.baseBidIncrement,
          countdownDuration: config.countdownDuration,
          maxPlayersPerManager: config.maxPlayersPerManager,
          minPlayersPerManager: config.minPlayersPerManager,
          autoAdvance: config.autoAdvance,
          unsoldReturnToPool: config.unsoldReturnToPool,
          categoryLimits: config.categoryLimits,
        },
      };

      const res = await auctionApi.create(payload);
      const auctionId = res.data.data._id;
      toast.success('Auction created successfully!');
      onSuccess(auctionId);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create auction');
    } finally {
      setSubmitting(false);
    }
  };

  // Helper to get player category badge color
  const categoryColor: Record<string, BadgeVariant> = {
  icon: 'gold', 
  A: 'red', 
  B: 'blue', 
  C: 'gray', 
  D: 'gray', 
  emerging: 'green',
};

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Setup Auction" size="xl">
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <div className="space-y-6 max-h-[70vh] overflow-y-auto px-1">
          {/* Player Selection */}
          <div>
            <h3 className="font-bold text-white mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-volt-400" /> Select Players ({selectedPlayerIds.length}/{eligiblePlayers.length})
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto border border-white/10 rounded-xl p-2">
              {eligiblePlayers.map((player) => (
                <label
                  key={player._id}
                  className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                    selectedPlayerIds.includes(player._id)
                      ? 'bg-volt-400/10 border border-volt-400/30'
                      : 'bg-pitch-800/50 border border-white/5 hover:bg-pitch-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedPlayerIds.includes(player._id)}
                    onChange={() => handlePlayerToggle(player._id)}
                    className="w-4 h-4"
                  />
                  <span className="text-sm text-white flex-1">
                    {player.firstName} {player.lastName}
                  </span>
                  <Badge variant={categoryColor[player.category] || 'gray'} size="sm">
                    {player.category?.toUpperCase()}
                  </Badge>
                </label>
              ))}
              {eligiblePlayers.length === 0 && (
                <p className="text-slate-500 text-sm col-span-full text-center py-4">
                  No eligible players found. Please add players to the tournament first.
                </p>
              )}
            </div>
          </div>

          {/* Manager Budgets */}
          <div>
            <h3 className="font-bold text-white mb-3 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-field-400" /> Manager Budgets
            </h3>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {managerBudgets.map((item) => (
                <div key={item.teamId} className="flex items-center gap-3 bg-pitch-800/50 rounded-xl p-3">
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-white">{item.teamName}</p>
                    <p className="text-xs text-slate-500">{item.managerName}</p>
                  </div>
                  <div className="w-40">
                    <Input
                      type="number"
                      value={item.budget}
                      onChange={(e:any) => updateBudget(item.teamId, Number(e.target.value))}
                      min={0}
                      step={10000}
                      className="text-right font-mono"
                      label=""
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Auction Configuration */}
          <div>
            <h3 className="font-bold text-white mb-3 flex items-center gap-2">
              <Zap className="w-4 h-4 text-volt-400" /> Auction Rules
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Base Bid Increment (₹)"
                type="number"
                value={config.baseBidIncrement}
                onChange={(e:any) => setConfig({ ...config, baseBidIncrement: Number(e.target.value) })}
                min={100}
                step={500}
              />
              <Input
                label="Countdown Duration (seconds)"
                type="number"
                value={config.countdownDuration}
                onChange={(e:any) => setConfig({ ...config, countdownDuration: Number(e.target.value) })}
                min={10}
                max={120}
              />
              <Input
                label="Max Players Per Manager"
                type="number"
                value={config.maxPlayersPerManager}
                onChange={(e:any) => setConfig({ ...config, maxPlayersPerManager: Number(e.target.value) })}
                min={5}
                max={30}
              />
              <Input
                label="Min Players Per Manager"
                type="number"
                value={config.minPlayersPerManager}
                onChange={(e:any) => setConfig({ ...config, minPlayersPerManager: Number(e.target.value) })}
                min={0}
                max={25}
              />
              <label className="flex items-center gap-2 col-span-full">
                <input
                  type="checkbox"
                  checked={config.autoAdvance}
                  onChange={(e:any) => setConfig({ ...config, autoAdvance: e.target.checked })}
                  className="w-4 h-4"
                />
                <span className="text-sm text-slate-300">Auto-advance to next player after sold/unsold</span>
              </label>
              <label className="flex items-center gap-2 col-span-full">
                <input
                  type="checkbox"
                  checked={config.unsoldReturnToPool}
                  onChange={(e:any) => setConfig({ ...config, unsoldReturnToPool: e.target.checked })}
                  className="w-4 h-4"
                />
                <span className="text-sm text-slate-300">Unsold players return to player pool</span>
              </label>
            </div>
          </div>

          {/* Validation summary */}
          {(() => {
            const teamCount = managerBudgets.length;
            const minNeeded = teamCount * config.minPlayersPerManager;
            const isOk = selectedPlayerIds.length >= minNeeded;
            return (
              <div className={`rounded-xl p-3 border text-xs ${isOk ? 'bg-field-400/5 border-field-400/20 text-field-400' : 'bg-ember-400/10 border-ember-400/30 text-ember-300'}`}>
                <span className="font-bold mr-1">{isOk ? '✓' : '✗'}</span>
                {teamCount} teams × {config.minPlayersPerManager} min = {minNeeded} players required · You selected {selectedPlayerIds.length}
                {!isOk && ` — select at least ${minNeeded - selectedPlayerIds.length} more`}
              </div>
            );
          })()}

          {/* Note: creating replaces any active/pending auction for this tournament */}
          <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3 text-xs text-amber-300">
            <span className="font-bold">Note:</span> Creating a new auction will cancel any existing pending/active auction for this tournament. Once an auction is <span className="font-bold">completed</span>, no new auction can be created — the tournament proceeds to fixtures.
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4 border-t border-white/10">
            <Button onClick={handleSubmit} isLoading={submitting} className="flex-1">
              Create Auction
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};