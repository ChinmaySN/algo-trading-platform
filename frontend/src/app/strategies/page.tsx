'use client';

import { useState, useEffect } from 'react';

interface Strategy {
  id: string;
  name: string;
  isEnabled: boolean;
  state: string;
  strategyToken: string;
  createdAt: string;
  legs?: StrategyLeg[];
}

interface StrategyLeg {
  id: string;
  symbol: string;
  exchange: string;
  quantity: number;
  orderType: 'MARKET' | 'LIMIT';
  productType: 'INTRADAY' | 'DELIVERY';
  stopLoss?: number;
  target?: number;
  trailingStopLoss?: number;
}

export default function StrategiesPage() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

  // Form state for creating a strategy
  const [formData, setFormData] = useState({
    name: '',
    brokerAccountId: '',
    isEnabled: true,
  });

  // Leg configuration state
  const [legs, setLegs] = useState<Omit<StrategyLeg, 'id'>[]>([
    {
      symbol: 'NIFTY50',
      exchange: 'NSE',
      quantity: 1,
      orderType: 'MARKET',
      productType: 'INTRADAY',
      stopLoss: undefined,
      target: undefined,
      trailingStopLoss: undefined,
    },
  ]);


  useEffect(() => {
    fetchStrategies();
  }, []);

  const fetchStrategies = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${apiUrl}/strategies`);
      if (response.ok) {
        const data = await response.json();
        setStrategies(data.strategies || []);
      }
    } catch (error) {
      console.error('Error fetching strategies:', error);
    } finally {
      setLoading(false);
    }
  };

  const addLeg = () => {
    setLegs([
      ...legs,
      {
        symbol: 'NIFTY50',
        exchange: 'NSE',
        quantity: 1,
        orderType: 'MARKET',
        productType: 'INTRADAY',
        stopLoss: undefined,
        target: undefined,
        trailingStopLoss: undefined,
      },
    ]);
  };

  const removeLeg = (index: number) => {
    setLegs(legs.filter((_, i) => i !== index));
  };

  const updateLeg = (index: number, field: string, value: any) => {
    const updatedLegs = [...legs];
    updatedLegs[index] = { ...updatedLegs[index], [field]: value };
    setLegs(updatedLegs);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      // In production, you'll need JWT token from auth context
      const token = 'YOUR_JWT_TOKEN'; // Replace with actual token from auth context
      
      const response = await fetch(`${apiUrl}/strategies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...formData,
          legs, // Include legs configuration
        }),
      });

      if (response.ok) {
        const newStrategy = await response.json();
        setStrategies([...strategies, newStrategy]);
        setShowCreateForm(false);
        await fetchStrategies();        // Reset form
        setFormData({ name: '', brokerAccountId: '', isEnabled: true });
        setLegs([{
          symbol: 'NIFTY50',
          exchange: 'NSE',
          quantity: 1,
          orderType: 'MARKET',
          productType: 'INTRADAY',
        }]);
      } else {
        const error = await response.json();
        alert(`Error: ${error.message || 'Failed to create strategy'}`);
      }
    } catch (error) {
      alert('Failed to create strategy. Make sure backend is running.');
      console.error(error);
    }
  };

  const toggleStrategyState = async (strategyId: string, currentState: string) => {
    try {
      const endpoint = currentState === 'RUNNING' ? 'stop' : 'start';
      
      const response = await fetch(`${apiUrl}/strategies/${strategyId}/${endpoint}`, {
        method: 'POST',
      });

      if (response.ok) {
        await fetchStrategies();
      } else {
        const error = await response.json().catch(() => ({ message: 'Unknown error' }));
        alert(`Error: ${error.message || 'Failed to update strategy state'}`);
      }
    } catch (error) {
      alert('Failed to update strategy. Make sure backend is running.');
      console.error(error);
    }
  };

  const handleDeleteStrategy = async (strategyId: string, strategyName: string) => {
    if (!confirm(`Are you sure you want to delete "${strategyName}"? This action cannot be undone.`)) {
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/strategies/${strategyId}`, {
        method: 'DELETE',
      });

      if (response.ok || response.status === 204) {
        await fetchStrategies();
        alert('Strategy deleted successfully');
      } else {
        const error = await response.json().catch(() => ({ message: 'Unknown error' }));
        alert(`Error: ${error.message || 'Failed to delete strategy'}`);
      }
    } catch (error) {
      alert('Failed to delete strategy. Make sure backend is running.');
      console.error(error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-600">Loading strategies...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-8">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Trading Strategies</h1>
          <button
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            {showCreateForm ? 'Cancel' : '+ New Strategy'}
          </button>
        </div>

        {/* Create Strategy Form */}
        {showCreateForm && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <h2 className="text-xl font-semibold mb-6">Create New Strategy</h2>
            
            <form onSubmit={handleSubmit}>
              {/* Basic Information */}
              <div className="space-y-4 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Strategy Name
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="e.g., NIFTY Momentum Strategy"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Broker Account ID
                  </label>
                  <input
                    type="text"
                    value={formData.brokerAccountId}
                    onChange={(e) => setFormData({ ...formData, brokerAccountId: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Enter your broker account UUID"
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">
                    You'll get this from your broker account setup
                  </p>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="isEnabled"
                    checked={formData.isEnabled}
                    onChange={(e) => setFormData({ ...formData, isEnabled: e.target.checked })}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                  />
                  <label htmlFor="isEnabled" className="ml-2 block text-sm text-gray-700">
                    Enable strategy immediately
                  </label>
                </div>
              </div>

              {/* Legs Configuration */}
              <div className="border-t pt-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">Strategy Legs</h3>
                  <button
                    type="button"
                    onClick={addLeg}
                    className="px-3 py-1 text-sm bg-green-600 text-white rounded hover:bg-green-700"
                  >
                    + Add Leg
                  </button>
                </div>

                <div className="space-y-6">
                  {legs.map((leg, index) => (
                    <div key={index} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                      <div className="flex justify-between items-center mb-4">
                        <h4 className="font-medium text-gray-900">Leg {index + 1}</h4>
                        {legs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLeg(index)}
                            className="text-red-600 hover:text-red-800 text-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Symbol
                          </label>
                          <input
                            type="text"
                            value={leg.symbol}
                            onChange={(e) => updateLeg(index, 'symbol', e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                            placeholder="NIFTY50"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Exchange
                          </label>
                          <select
                            value={leg.exchange}
                            onChange={(e) => updateLeg(index, 'exchange', e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                          >
                            <option value="NSE">NSE</option>
                            <option value="BSE">BSE</option>
                            <option value="MCX">MCX (Commodities)</option>
                            <option value="NFO">NFO (Futures & Options)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Quantity
                          </label>
                          <input
                            type="number"
                            value={leg.quantity}
                            onChange={(e) => updateLeg(index, 'quantity', parseInt(e.target.value))}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                            min="1"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Order Type
                          </label>
                          <select
                            value={leg.orderType}
                            onChange={(e) => updateLeg(index, 'orderType', e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                          >
                            <option value="MARKET">Market</option>
                            <option value="LIMIT">Limit</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Product Type
                          </label>
                          <select
                            value={leg.productType}
                            onChange={(e) => updateLeg(index, 'productType', e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                          >
                            <option value="INTRADAY">Intraday (MIS)</option>
                            <option value="DELIVERY">Delivery (CNC)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Stop Loss (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={leg.stopLoss || ''}
                            onChange={(e) => updateLeg(index, 'stopLoss', e.target.value ? parseFloat(e.target.value) : undefined)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                            placeholder="Optional"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Target (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={leg.target || ''}
                            onChange={(e) => updateLeg(index, 'target', e.target.value ? parseFloat(e.target.value) : undefined)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                            placeholder="Optional"
                          />
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Trailing SL (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={leg.trailingStopLoss || ''}
                            onChange={(e) => updateLeg(index, 'trailingStopLoss', e.target.value ? parseFloat(e.target.value) : undefined)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                            placeholder="Optional"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Submit Button */}
              <div className="mt-6 flex gap-4">
                <button
                  type="submit"
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                >
                  Create Strategy
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-6 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Strategies List */}
        <div className="bg-white rounded-lg shadow-md p-6">
          {strategies.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-gray-400 mb-4">
                <svg className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">No strategies yet</h3>
              <p className="text-gray-600">Create your first trading strategy to get started</p>
            </div>
          ) : (
            <div className="space-y-4">
              {strategies.map((strategy) => (
                <div key={strategy.id} className="border border-gray-200 rounded-lg p-4 hover:border-blue-500 transition">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-semibold text-lg">{strategy.name}</h3>
                      <p className="text-sm text-gray-600">Token: {strategy.strategyToken}</p>
                      <div className="mt-2 flex gap-2">
                        <span className={`px-2 py-1 text-xs rounded ${
                          strategy.state === 'RUNNING' ? 'bg-green-100 text-green-800' :
                          strategy.state === 'STOPPED' ? 'bg-gray-100 text-gray-800' :
                          strategy.state === 'ERROR' ? 'bg-red-100 text-red-800' :
                          'bg-yellow-100 text-yellow-800'
                        }`}>
                          {strategy.state}
                        </span>
                        <span className={`px-2 py-1 text-xs rounded ${
                          strategy.isEnabled ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'
                        }`}>
                          {strategy.isEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => toggleStrategyState(strategy.id, strategy.state)}
                        className={`px-3 py-1 text-sm rounded ${
                          strategy.state === 'RUNNING' 
                            ? 'bg-orange-100 text-orange-700 hover:bg-orange-200' 
                            : 'bg-green-100 text-green-700 hover:bg-green-200'
                        }`}
                      >
                        {strategy.state === 'RUNNING' ? 'Stop' : 'Start'}
                      </button>
                      <button className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded">
                        Edit
                      </button>
                      <button 
                        onClick={() => handleDeleteStrategy(strategy.id, strategy.name)}
                        className="px-3 py-1 text-sm bg-red-100 text-red-700 hover:bg-red-200 rounded"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
