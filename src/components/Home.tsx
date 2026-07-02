import React, { useState } from 'react';
import { Send } from 'lucide-react';

interface HomeProps {
  onCreate: () => void;
  onJoin: (id: string) => void;
}

export function Home({ onCreate, onJoin }: HomeProps) {
  const [joinId, setJoinId] = useState('');

  return (
    <div className="flex flex-col items-center justify-center flex-1 w-full px-4 space-y-12 h-full">
      <div className="text-center space-y-4 max-w-xl">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-xl bg-blue-600 shadow-[0_0_15px_rgba(37,99,235,0.3)] mb-4 border border-blue-500/20">
          <Send className="w-8 h-8 text-white -ml-1" />
        </div>
        <h1 className="text-4xl md:text-5xl font-sans font-semibold tracking-tight text-white">
          LocalDrop
        </h1>
        <p className="text-gray-400 text-sm">
          Fast, secure peer-to-peer file transfer over your local network. No cloud storage limits, no uploads to external servers.
        </p>
      </div>

      <div className="flex flex-col md:flex-row items-center gap-6 w-full max-w-5xl">
        <button
          onClick={onCreate}
          className="w-full flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 px-6 rounded transition-colors shadow-[0_0_10px_rgba(37,99,235,0.2)]"
        >
          <Send className="w-4 h-4" />
          Create Room
        </button>

        <div className="flex w-full flex-1">
          <input
            type="text"
            placeholder="ROOM CODE"
            value={joinId}
            onChange={(e) => setJoinId(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && joinId.length > 2) {
                onJoin(joinId);
              }
            }}
            maxLength={6}
            className="w-full bg-[#161B22] border border-white/10 text-white font-mono tracking-widest placeholder:tracking-normal px-4 py-3 rounded-l focus:outline-none focus:border-blue-500/50"
          />
          <button
            onClick={() => {
              if (joinId.length > 2) onJoin(joinId);
            }}
            disabled={joinId.length < 3}
            className="bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white font-medium px-4 py-3 rounded-r transition-colors border border-white/10 border-l-0"
          >
            Join
          </button>
        </div>
      </div>
    </div>
  );
}
