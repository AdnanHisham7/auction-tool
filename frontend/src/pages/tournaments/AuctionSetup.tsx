// src/pages/tournaments/AuctionSetup.tsx
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { toast } from 'sonner';
import { auctionApi } from '../../services/api';
import { RootState } from '../../store';
import { Button, Card, Input, Select, Badge, Skeleton, Modal } from '../../components/ui';
import { Plus, Play, Users, Zap, Timer, Wallet } from 'lucide-react';

interface AuctionConfig {
  baseBidIncrement: number;
  countdownDuration: number;
  maxPlayersPerManager: number;
  minPlayersPerManager: number;
  autoAdvance: boolean;
  unsoldReturnToPool: boolean;
}

const defaultConfig: AuctionConfig = {
  baseBidIncrement: 1000,
  countdownDuration: 30,
  maxPlayersPerManager: 15,
  minPlayersPerManager: 11,
  autoAdvance: true,
  unsoldReturnToPool: false,
};

export const AuctionSetup: React.FC = () => {
  const { id: tournamentId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useSelector((s: RootState) => s.auth);

  const [tournament, setTournament] = useState<any>(null);
  const [auction, setAuction] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [managers, setManagers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    config: { ...defaultConfig },
    playerIds: [] as string[],
    managerBudgets: [] as Array<{ managerId: string; teamId: string; budget: number }>,
  });

  // Load tournament, existing auction, players & managers
  useEffect(() => {
    if (!tournamentId) return;

    const loadData = async () => {
      try {
        setLoading(true);
        const [tRes, pRes, mRes] = await Promise.all([
          // Assume you have tournamentApi
          import('../../services/api').then(({ tournamentApi }) => tournamentApi.getById(tournamentId)),
          // Eligible players
          import('../../services/api').then(({ playerApi }) => playerApi.getEligible(tournamentId)),
          // Managers/Teams
          import('../../services/api').then(({ teamApi }) => teamApi.listByTournament(tournamentId)),
        ]);

        setTournament(tRes.data.data);
        
        if (tRes.data.data.auctionId) {
          const aRes = await auctionApi.getById(tRes.data.data.auctionId);
          setAuction(aRes.data.data);
        }

        setPlayers(pRes.data.data || []);
        setManagers(mRes.data.data || []);
      } catch (err: any) {
        toast.error('Failed to load auction setup data');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [tournamentId]);

  const handleCreateAuction = async () => {
    if (!tournamentId || formData.playerIds.length === 0 || formData.managerBudgets.length === 0) {
      toast.error('Please select players and assign budgets');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        name: formData.name || `${tournament?.name} Auction`,
        config: formData.config,
        playerIds: formData.playerIds,
        managerBudgets: formData.managerBudgets,
      };

      const res = await auctionApi.create({ ...payload, tournamentId });
      setAuction(res.data.data);
      setShowCreateModal(false);
      toast.success('Auction created successfully!');
      
      // Refresh tournament status
      window.location.reload();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create auction');
    } finally {
      setCreating(false);
    }
  };

  const handleStartAuction = async () => {
    if (!auction?._id) return;
    setStarting(true);
    try {
      await auctionApi.start(auction._id);
      toast.success('Auction started!');
      navigate(`/auctions/${auction._id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to start auction');
    } finally {
      setStarting(false);
    }
  };

  const togglePlayer = (playerId: string) => {
    setFormData(prev => ({
      ...prev,
      playerIds: prev.playerIds.includes(playerId)
        ? prev.playerIds.filter(id => id !== playerId)
        : [...prev.playerIds, playerId]
    }));
  };

  const updateManagerBudget = (managerId: string, teamId: string, budget: number) => {
    setFormData(prev => {
      const existing = prev.managerBudgets.findIndex(m => m.managerId === managerId);
      const newBudgets = [...prev.managerBudgets];

      if (existing >= 0) {
        newBudgets[existing].budget = budget;
      } else {
        newBudgets.push({ managerId, teamId, budget });
      }

      return { ...prev, managerBudgets: newBudgets };
    });
  };

  if (loading) return <Skeleton className="h-96" />;

  // If auction already exists
  if (auction) {
    return (
      <Card className="p-8 text-center">
        <div className="mx-auto w-20 h-20 bg-volt-400/10 rounded-full flex items-center justify-center mb-6">
          <Zap className="w-12 h-12 text-volt-400" />
        </div>
        <h3 className="font-display font-black text-3xl text-white mb-2">{auction.name}</h3>
        <Badge variant={auction.status === 'active' ? 'green' : 'yellow'} className="mb-6">
          {auction.status.toUpperCase()}
        </Badge>

        <div className="grid grid-cols-3 gap-6 mb-8 max-w-md mx-auto">
          <div>
            <p className="text-4xl font-display font-black text-volt-400">{auction.playerSlots?.length || 0}</p>
            <p className="text-xs text-slate-500">PLAYERS</p>
          </div>
          <div>
            <p className="text-4xl font-display font-black text-field-400">{auction.managerWallets?.length || 0}</p>
            <p className="text-xs text-slate-500">MANAGERS</p>
          </div>
          <div>
            <p className="text-4xl font-display font-black text-ice-400">{auction.roomCode}</p>
            <p className="text-xs text-slate-500">ROOM CODE</p>
          </div>
        </div>

        {auction.status === 'pending' && (
          <Button 
            size="lg" 
            icon={<Play className="w-5 h-5" />} 
            isLoading={starting}
            onClick={handleStartAuction}
          >
            START AUCTION NOW
          </Button>
        )}

        {auction.status === 'active' && (
          <Button size="lg" onClick={() => navigate(`/auctions/${auction._id}`)}>
            GO TO LIVE AUCTION ROOM →
          </Button>
        )}

        {auction.status === 'completed' && (
          <Button onClick={() => navigate(`/auctions/${auction._id}/results`)}>
            View Results
          </Button>
        )}
      </Card>
    );
  }

  // Create new auction form
  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="font-display font-black text-3xl text-white">Auction Setup</h2>
          <p className="text-slate-400">Configure player auction for this tournament</p>
        </div>
        <Button icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreateModal(true)}>
          Create New Auction
        </Button>
      </div>

      <Modal 
        isOpen={showCreateModal} 
        onClose={() => setShowCreateModal(false)} 
        title="Create Player Auction"
        size="xl"
      >
        <div className="space-y-8 max-h-[75vh] overflow-y-auto pr-2">
          {/* Basic Info */}
          <div>
            <Input
              label="Auction Name"
              placeholder={`${tournament?.name} - Player Auction`}
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
            />
          </div>

          {/* Auction Config */}
          <div className="grid grid-cols-2 gap-6">
            <Input
              label="Bid Increment (₹)"
              type="number"
              value={formData.config.baseBidIncrement}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                config: { ...prev.config, baseBidIncrement: Number(e.target.value) }
              }))}
            />
            <Input
              label="Countdown (seconds)"
              type="number"
              value={formData.config.countdownDuration}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                config: { ...prev.config, countdownDuration: Number(e.target.value) }
              }))}
            />
            <Input
              label="Max Players per Manager"
              type="number"
              value={formData.config.maxPlayersPerManager}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                config: { ...prev.config, maxPlayersPerManager: Number(e.target.value) }
              }))}
            />
            <Input
              label="Min Players per Manager"
              type="number"
              value={formData.config.minPlayersPerManager}
              onChange={(e) => setFormData(prev => ({
                ...prev,
                config: { ...prev.config, minPlayersPerManager: Number(e.target.value) }
              }))}
            />
          </div>

          {/* Players Selection */}
          <div>
            <p className="font-bold mb-3 flex items-center gap-2">
              <Users className="w-5 h-5" /> Select Players for Auction ({formData.playerIds.length} selected)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto border border-white/10 rounded-2xl p-4">
              {players.map((player: any) => (
                <div
                  key={player._id}
                  onClick={() => togglePlayer(player._id)}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    formData.playerIds.includes(player._id)
                      ? 'border-volt-400 bg-volt-400/10'
                      : 'border-white/10 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {player.photo ? (
                      <img src={player.photo} className="w-12 h-12 rounded-lg object-cover" />
                    ) : (
                      <div className="w-12 h-12 bg-pitch-700 rounded-lg flex items-center justify-center text-xl">
                        {player.jerseyNumber || '?'}
                      </div>
                    )}
                    <div>
                      <p className="font-semibold">{player.firstName} {player.lastName}</p>
                      <p className="text-xs text-slate-400">{player.position} • ₹{player.basePrice}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Manager Budget Assignment */}
          <div>
            <p className="font-bold mb-3 flex items-center gap-2">
              <Wallet className="w-5 h-5" /> Assign Budgets to Managers
            </p>
            <div className="space-y-4">
              {managers.map((team: any) => {
                const manager = team.managerId;
                return (
                  <div key={team._id} className="flex items-center gap-4 bg-pitch-800 p-4 rounded-2xl">
                    <div className="flex-1">
                      <p className="font-semibold">{team.name}</p>
                      <p className="text-sm text-slate-400">{manager?.firstName} {manager?.lastName}</p>
                    </div>
                    <Input
                      type="number"
                      placeholder="Budget (₹)"
                      className="w-48"
                      onChange={(e) => updateManagerBudget(manager._id, team._id, Number(e.target.value))}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex gap-3 pt-6 border-t border-white/10">
            <Button variant="secondary" onClick={() => setShowCreateModal(false)} className="flex-1">
              Cancel
            </Button>
            <Button 
              onClick={handleCreateAuction} 
              isLoading={creating}
              className="flex-1"
            >
              Create Auction
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};