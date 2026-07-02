
import React, { useState } from 'react';
import { Home } from './components/Home';
import { Room } from './components/Room';

export default function App() {
  const [roomId, setRoomId] = useState<string | null>(() => sessionStorage.getItem('currentRoomId'));

  const handleCreate = () => {
    const id = Math.random().toString(36).substring(2, 8).toUpperCase();
    sessionStorage.setItem('currentRoomId', id);
    setRoomId(id);
  };

  const handleJoin = (id: string) => {
    const upperId = id.toUpperCase();
    sessionStorage.setItem('currentRoomId', upperId);
    setRoomId(upperId);
  };

  const handleLeave = () => {
    sessionStorage.removeItem('currentRoomId');
    setRoomId(null);
  };

  return (
    <div className="h-full min-h-screen bg-[#0F1115] text-[#D1D5DB] flex flex-col font-sans overflow-hidden">
      <header className="h-14 border-b border-white/10 bg-[#161B22] flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center font-bold text-white shadow-lg shadow-blue-900/20">LD</div>
          <h1 className="text-lg font-semibold tracking-tight text-white">LocalDrop <span className="text-blue-400 font-mono text-xs ml-2">v2.0.4-stable</span></h1>
        </div>
        {roomId && (
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 px-3 py-1 bg-green-500/10 border border-green-500/20 rounded-full">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
              <span className="text-xs font-mono text-green-400">Room: {roomId}</span>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 flex overflow-hidden">
        {!roomId ? (
          <Home onCreate={handleCreate} onJoin={handleJoin} />
        ) : (
          <Room
            roomId={roomId}
            onLeave={handleLeave}
          />
        )}
      </main>

      <footer className="h-8 bg-[#161B22] border-t border-white/5 flex items-center justify-between px-4 text-[10px] text-gray-500 shrink-0">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> TCP/UDP Stack Ready</span>
          <span>WebRTC P2P</span>
        </div>
        <div className="flex items-center gap-4">
          <span>Encryption: DTLS/SRTP</span>
        </div>
      </footer>
    </div>
  );
}
