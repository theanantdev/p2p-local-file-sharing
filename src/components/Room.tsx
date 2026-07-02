import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { P2PClient, ConnectionState, TransferUpdate } from '../lib/p2p';
import { Wifi, Copy, File, UploadCloud, CheckCircle, XCircle, Loader2, Ban } from 'lucide-react';
import { cn } from '../lib/utils';

interface RoomProps {
  roomId: string;
  onLeave: () => void;
}

function formatBytes(bytes: number, decimals = 2) {
  if (!+bytes) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

export function Room({ roomId, onLeave }: RoomProps) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [transferUpdate, setTransferUpdate] = useState<TransferUpdate>({ status: 'idle', progress: 0 });
  const [error, setError] = useState<string | null>(null);
  const [receivedFiles, setReceivedFiles] = useState<{ url: string; name: string }[]>([]);

  const clientRef = useRef<P2PClient | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Screen Wake Lock & BeforeUnload (Navigation Guard)
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        }
      } catch (err) {
        console.warn('Wake lock failed', err);
      }
    };

    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'Are you sure you want to leave? Active transfers will be interrupted.';
      return e.returnValue;
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      if (wakeLock) wakeLock.release().catch(() => { });
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // Inactivity Timer
  const isTransferring = transferUpdate.status === 'sending' || transferUpdate.status === 'receiving';

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timeoutId);
      // Only run inactivity timer if we are NOT actively transferring a file
      if (!isTransferring) {
        timeoutId = setTimeout(() => {
          alert('Disconnected due to 3 minutes of inactivity.');
          onLeave();
        }, 3 * 60 * 1000); // 3 minutes timeout
      }
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach(e => document.addEventListener(e, resetTimer));

    resetTimer();

    return () => {
      clearTimeout(timeoutId);
      events.forEach(e => document.removeEventListener(e, resetTimer));
    };
  }, [onLeave, isTransferring]);

  useEffect(() => {
    const client = new P2PClient({
      onConnectionChange: (state) => setConnectionState(state),
      onTransferUpdate: (update) => setTransferUpdate(update),
      onFileReceived: (file) => setReceivedFiles(prev => [...prev, file]),
      onError: (err) => setError(err),
    });

    clientRef.current = client;
    client.joinRoom(roomId);

    return () => {
      client.disconnect();
    };
  }, [roomId]);

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && clientRef.current) {
      setError(null);
      clientRef.current.sendFile(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''; // reset
    }
  };

  const copyRoomId = () => {
    navigator.clipboard.writeText(roomId);
  };

  const cancelTransfer = () => {
    clientRef.current?.cancelTransfer();
  };

  const leaveRoom = () => {
    if (isTransferring) {
      clientRef.current?.cancelTransfer();
    }
    onLeave();
  };

  return (
    <div className="flex flex-col flex-1 w-full h-full p-6 space-y-6 overflow-y-auto max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-[#161B22] border border-white/5 p-4 rounded-xl shadow-sm gap-4">
        <div className="flex items-center gap-4">
          <div className={cn(
            "p-3 rounded-lg transition-colors border",
            connectionState === 'connected' ? "bg-green-500/10 border-green-500/20 text-green-400" :
              connectionState === 'waiting' ? "bg-blue-600/10 border-blue-600/30 text-blue-400" :
                "bg-[#1F2937] border-white/5 text-gray-400"
          )}>
            <Wifi className={cn("w-6 h-6", connectionState === 'connecting' && "animate-pulse")} />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-gray-500 font-bold mb-1">Room Code</div>
            <div className="text-xl font-mono font-bold tracking-widest text-white flex items-center gap-2">
              {roomId}
              <button onClick={copyRoomId} title="Copy Code" className="p-1 hover:bg-white/5 rounded transition-colors group border border-transparent hover:border-white/10">
                <Copy className="w-4 h-4 text-gray-400 group-hover:text-white" />
              </button>
            </div>
          </div>
        </div>
        <button onClick={leaveRoom} className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-white text-xs font-medium rounded border border-white/10 transition-colors whitespace-nowrap">
          Leave Room
        </button>
      </div>

      {error && (
        <div className="bg-red-500/10 text-red-400 p-4 rounded border border-red-500/20 flex items-center gap-3 text-sm">
          <XCircle className="w-5 h-5" />
          <p>{error}</p>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 bg-[#0F1115] border border-white/5 rounded-xl flex flex-col p-6 min-h-[400px]">
        {/* Connection State Info */}
        {(connectionState === 'disconnected' || connectionState === 'waiting' || connectionState === 'connecting') && !error && (
          <div className="flex-1 flex flex-col items-center justify-center space-y-4">
            {connectionState === 'disconnected' && (
              <>
                <h3 className="text-sm font-semibold text-white">Disconnected</h3>
                <p className="text-xs text-gray-500">The connection was lost.</p>
              </>
            )}
            {connectionState === 'waiting' && (
              <div className="animate-in fade-in duration-500 flex flex-col items-center">
                <div className="w-12 h-12 rounded bg-[#1F2937] flex items-center justify-center border border-white/5 mb-4 relative">
                  <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
                  <div className="absolute inset-0 border border-blue-500/50 rounded animate-ping opacity-20" />
                </div>
                <h3 className="text-sm font-semibold text-white">Waiting for peer...</h3>
                <p className="text-xs text-gray-500 mt-1">Share the room code with the person you want to connect with.</p>
              </div>
            )}
            {connectionState === 'connecting' && (
              <div className="flex flex-col items-center">
                <Loader2 className="w-8 h-8 text-blue-400 animate-spin mb-4" />
                <h3 className="text-sm font-medium text-white">Establishing P2P Connection</h3>
              </div>
            )}
          </div>
        )}

        {/* Drop Zone */}
        {connectionState === 'connected' && transferUpdate.status === 'idle' && (
          <div className="flex-1 flex flex-col">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-green-500" />
                Connected
              </h2>
              <p className="text-xs text-gray-500">Ready to send or receive files.</p>
            </div>

            <label className="flex-1 min-h-[200px] border-2 border-dashed border-white/10 bg-[#161B22]/30 hover:bg-[#161B22]/50 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer group">
              <input type="file" className="hidden" ref={fileInputRef} onChange={handleFileSelect} />
              <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mb-3 group-hover:bg-blue-600/20 group-hover:text-blue-400 transition-colors">
                <UploadCloud className="w-6 h-6 text-gray-400 group-hover:text-blue-400" />
              </div>
              <p className="text-sm text-gray-300">Click to select file to send</p>
              <p className="text-xs text-gray-500 mt-1">Files are chunked and verified automatically</p>
            </label>
          </div>
        )}

        {/* Transfer Progress */}
        {(transferUpdate.status === 'sending' || transferUpdate.status === 'receiving' || transferUpdate.status === 'complete' || transferUpdate.status === 'canceled') && transferUpdate.file && (
          <div className="flex-1 flex flex-col">
            <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4"></path></svg>
              {transferUpdate.status === 'canceled' ? 'Transfer Canceled' : 'Active Transfer'}
            </h2>

            <div className="bg-[#161B22] border border-white/5 rounded-xl p-4">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-[#1F2937] flex items-center justify-center border border-white/5">
                    <File className="w-5 h-5 text-gray-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-white max-w-[200px] sm:max-w-[300px] truncate" title={transferUpdate.file.name}>{transferUpdate.file.name}</h3>
                    <p className="text-xs text-gray-500">
                      {transferUpdate.status === 'sending' ? 'Sending' :
                        transferUpdate.status === 'receiving' ? 'Receiving' :
                          transferUpdate.status === 'canceled' ? 'Canceled' : 'Complete'} • {formatBytes(transferUpdate.file.size)}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-mono text-blue-400">{Math.round(transferUpdate.progress)}%</p>
                  <p className="text-[10px] text-gray-500">
                    {transferUpdate.status === 'complete' ? 'Done' :
                      transferUpdate.status === 'canceled' ? 'Canceled' : 'In Progress'}
                  </p>
                </div>
              </div>
              <div className="w-full h-2 bg-[#0F1115] rounded-full overflow-hidden mt-4">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    transferUpdate.status === 'complete'
                      ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]"
                      : transferUpdate.status === 'canceled'
                        ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"
                      : "bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"
                  )}
                  style={{ width: `${transferUpdate.progress}%` }}
                />
              </div>

              <div className="mt-3 flex gap-2 text-[10px] font-mono">
                <span className="px-2 py-0.5 bg-blue-500/10 text-blue-400 rounded border border-blue-500/20">WebRTC</span>
                <span className="px-2 py-0.5 bg-green-500/10 text-green-400 rounded border border-green-500/20">CHUNKS: 64KB</span>
              </div>
            </div>

            {(transferUpdate.status === 'sending' || transferUpdate.status === 'receiving') && (
              <button
                onClick={cancelTransfer}
                className="w-full py-2.5 mt-6 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-medium rounded border border-red-500/30 transition-colors flex items-center justify-center gap-2"
              >
                <Ban className="w-4 h-4" />
                Cancel Transfer
              </button>
            )}

            {transferUpdate.status === 'complete' && (
              <button
                onClick={() => setTransferUpdate({ status: 'idle', progress: 0 })}
                className="w-full py-2.5 mt-6 bg-white/5 hover:bg-white/10 text-white text-xs font-medium rounded border border-white/10 transition-colors"
              >
                Send Another File
              </button>
            )}

            {transferUpdate.status === 'canceled' && (
              <button
                onClick={() => setTransferUpdate({ status: 'idle', progress: 0 })}
                className="w-full py-2.5 mt-6 bg-white/5 hover:bg-white/10 text-white text-xs font-medium rounded border border-white/10 transition-colors"
              >
                Back to File Picker
              </button>
            )}
          </div>
        )}
      </div>

      {/* Received Files List */}
      {receivedFiles.length > 0 && (
        <div className="bg-[#161B22] border border-white/5 rounded-xl p-4">
          <h2 className="text-[10px] uppercase tracking-widest text-gray-500 font-bold mb-3 flex items-center gap-2">
            <CheckCircle className="w-3 h-3 text-green-500" />
            Received Files
          </h2>
          <div className="space-y-2">
            {receivedFiles.map((file, i) => (
              <div key={i} className="p-3 bg-[#0F1115] border border-white/5 rounded-lg flex items-center justify-between group">
                <div className="flex items-center gap-3 min-w-0 flex-1 mr-4">
                  <div className="w-8 h-8 rounded bg-[#1F2937] flex items-center justify-center text-gray-400 border border-white/5">
                    <File className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white truncate max-w-[150px] sm:max-w-full" title={file.name}>{file.name}</p>
                    <p className="text-[10px] text-gray-500 font-mono">Completed</p>
                  </div>
                </div>
                <a
                  href={file.url}
                  download={file.name}
                  className="px-3 py-1.5 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-600/30 text-xs font-medium rounded transition-colors whitespace-nowrap flex-shrink-0"
                >
                  Download
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
