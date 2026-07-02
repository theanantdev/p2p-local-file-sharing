import { io, Socket } from 'socket.io-client';

export type ConnectionState = 'disconnected' | 'waiting' | 'connecting' | 'connected' | 'error';
export type TransferState = 'idle' | 'sending' | 'receiving' | 'complete' | 'canceled';

export interface TransferUpdate {
    status: TransferState;
    progress: number;
    file?: { name: string; size: number; mime?: string };
}
/**
 * this class is responsible for managing the peer-to-peer connection and file transfer.
 */
export type EventCallbacks = {
    onConnectionChange: (state: ConnectionState) => void;
    onTransferUpdate: (update: TransferUpdate) => void;
    onFileReceived: (file: { url: string; name: string }) => void;
    onError: (err: string) => void;
};

export class P2PClient {
    private socket: Socket | null = null;
    private pc: RTCPeerConnection | null = null;
    private dc: RTCDataChannel | null = null;
    private roomId = '';
    private isInitiator = false;
    private cancelRequested = false;
    private activeFile: { name: string; size: number; mime?: string } | null = null;
    private cleanupIncomingTransfer: (() => void) | null = null;

    constructor(private callbacks: EventCallbacks) { }

    private initSocket() {
        if (!this.socket) {
            this.socket = io({ path: '/socket.io' });

            this.socket.io.on('reconnect', () => {
                if (this.roomId) {
                    this.socket!.emit('join-room', this.roomId);
                }
            });

            this.setupSocketEvents();
        }
    }

    private setupSocketEvents() {
        if (!this.socket) return;

        this.socket.on('created', (roomId) => {
            this.isInitiator = true;
            this.roomId = roomId;
            this.callbacks.onConnectionChange('waiting');
        });

        this.socket.on('joined', (roomId) => {
            this.isInitiator = false;
            this.roomId = roomId;
            this.callbacks.onConnectionChange('connecting');
        });

        this.socket.on('ready', async () => {
            if (this.isInitiator) {
                this.callbacks.onConnectionChange('connecting');
                this.initPeerConnection();
                const dc = this.pc!.createDataChannel('fileTransfer', {
                    ordered: true
                });
                this.setupDataChannel(dc);

                try {
                    const offer = await this.pc!.createOffer();
                    await this.pc!.setLocalDescription(offer);
                    this.socket!.emit('offer', this.roomId, offer);
                } catch (err) {
                    console.error(err);
                    this.callbacks.onError('Failed to create offer');
                }
            }
        });

        this.socket.on('offer', async (offer) => {
            if (!this.isInitiator) {
                this.initPeerConnection();
                try {
                    await this.pc!.setRemoteDescription(offer);
                    const answer = await this.pc!.createAnswer();
                    await this.pc!.setLocalDescription(answer);
                    this.socket!.emit('answer', this.roomId, answer);
                } catch (err) {
                    console.error(err);
                    this.callbacks.onError('Failed to handle offer');
                }
            }
        });

        this.socket.on('answer', async (answer) => {
            try {
                if (this.pc && this.pc.signalingState !== 'stable') {
                    await this.pc.setRemoteDescription(answer);
                }
            } catch (err) {
                console.error(err);
                this.callbacks.onError('Failed to handle answer');
            }
        });

        this.socket.on('ice-candidate', async (candidate) => {
            try {
                if (this.pc) {
                    await this.pc.addIceCandidate(candidate);
                }
            } catch (err) {
                console.error('Error adding ICE candidate', err);
            }
        });

        this.socket.on('full', () => {
            this.callbacks.onError('Room is full');
            this.disconnect();
        });

        this.socket.on('peer-left', () => {
            if (this.activeFile) {
                this.callbacks.onError('Peer left before the file transfer completed.');
            }
            this.callbacks.onConnectionChange('disconnected');
            this.callbacks.onTransferUpdate({ status: 'idle', progress: 0 });
            this.activeFile = null;
            this.cancelRequested = false;
            this.cleanupIncomingTransfer?.();
            this.cleanupIncomingTransfer = null;
            this.disconnectPC();
        });
    }

    private initPeerConnection() {
        this.pc = new RTCPeerConnection({
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        });

        this.pc.onicecandidate = (e) => {
            if (e.candidate && this.socket) {
                this.socket.emit('ice-candidate', this.roomId, e.candidate);
            }
        };

        this.pc.onconnectionstatechange = () => {
            if (this.pc?.connectionState === 'connected') {
                this.callbacks.onConnectionChange('connected');
            } else if (this.pc?.connectionState === 'disconnected' || this.pc?.connectionState === 'failed') {
                this.callbacks.onConnectionChange('disconnected');
            }
        };

        if (!this.isInitiator) {
            this.pc.ondatachannel = (e) => {
                this.setupDataChannel(e.channel);
            };
        }
    }

    private setupDataChannel(channel: RTCDataChannel) {
        this.dc = channel;
        this.dc.binaryType = 'arraybuffer';
        this.dc.bufferedAmountLowThreshold = 1024 * 1024 * 4; // 4MB

        let receiveBuffer: ArrayBuffer[] = [];
        let receivedSize = 0;
        let incomingMeta: { name: string; size: number; mime: string } | null = null;
        let lastUpdateTime = 0;

        let fileHandle: FileSystemFileHandle | null = null;
        let writable: FileSystemWritableFileStream | null = null;
        let writeQueue: Promise<void> = Promise.resolve();
        let receiveCanceled = false;

        const cleanupIncomingTransfer = () => {
            receiveCanceled = true;
            receiveBuffer = [];
            receivedSize = 0;
            incomingMeta = null;
            fileHandle = null;
            this.activeFile = null;
            if (writable) {
                writable.abort().catch(() => { });
                writable = null;
            }
            writeQueue = Promise.resolve();
        };

        this.cleanupIncomingTransfer = cleanupIncomingTransfer;

        this.dc.onopen = () => {
            this.callbacks.onConnectionChange('connected');
        };

        this.dc.onclose = () => {
            this.callbacks.onConnectionChange('disconnected');
        };

        this.dc.onmessage = async (e) => {
            if (typeof e.data === 'string') {
                try {
                    const msg = JSON.parse(e.data);
                    if (msg.type === 'meta') {
                        receiveCanceled = false;
                        incomingMeta = { name: msg.name, size: msg.size, mime: msg.mime } ;
                        this.activeFile = incomingMeta;
                        receiveBuffer = [];
                        receivedSize = 0;
                        fileHandle = null;
                        writable = null;
                        writeQueue = Promise.resolve();

                        try {
                            if (navigator.storage && navigator.storage.getDirectory) {
                                const root = await navigator.storage.getDirectory();
                                fileHandle = await root.getFileHandle(`localdrop_${Date.now()}_${msg.name}`, { create: true });
                                writable = await fileHandle.createWritable();
                            }
                        } catch (err) {
                            console.warn('OPFS not available, falling back to memory buffer', err);
                        }

                        this.callbacks.onTransferUpdate({
                            status: 'receiving',
                            progress: 0,
                            file: { name: msg.name, size: msg.size, mime: msg.mime }
                        });
                    } else if (msg.type === 'eof') {
                        if (receiveCanceled || !incomingMeta) return;

                        let url: string;
                        if (writable && fileHandle) {
                            await writeQueue;
                            await writable.close();
                            const file = await fileHandle.getFile();
                            url = URL.createObjectURL(file);
                        } else {
                            const blob = new Blob(receiveBuffer, { type: incomingMeta?.mime || 'application/octet-stream' });
                            url = URL.createObjectURL(blob);
                        }

                        this.callbacks.onFileReceived({ url, name: incomingMeta?.name || 'download' });
                        receiveBuffer = [];
                        writable = null;
                        fileHandle = null;
                        this.activeFile = null;
                        this.callbacks.onTransferUpdate({ status: 'complete', progress: 100, file: incomingMeta });
                    } else if (msg.type === 'cancel') {
                        const canceledFile = incomingMeta ? { name: incomingMeta.name, size: incomingMeta.size, mime: incomingMeta.mime } : this.activeFile || undefined;
                        cleanupIncomingTransfer();
                        this.callbacks.onTransferUpdate({ status: 'canceled', progress: 0, file: canceledFile });
                        this.callbacks.onError('The file transfer was canceled.');
                    }
                } catch (err) {
                    console.error('Failed to parse metadata', err);
                }
            } else if (e.data instanceof ArrayBuffer) {
                if (receiveCanceled) return;

                if (writable) {
                    writeQueue = writeQueue.then(() => writable?.write(e.data)).catch(err => {
                        console.error('Write error', err);
                        this.callbacks.onError('File write error');
                    });
                } else {
                    receiveBuffer.push(e.data);
                }

                receivedSize += e.data.byteLength;
                if (incomingMeta) {
                    const now = Date.now();
                    if (now - lastUpdateTime > 100) {
                        this.callbacks.onTransferUpdate({
                            status: 'receiving',
                            progress: Math.min(100, (receivedSize / incomingMeta.size) * 100),
                            file: { name: incomingMeta.name, size: incomingMeta.size }
                        });
                        lastUpdateTime = now;
                    }
                }
            }
        };
    }

    async joinRoom(id: string) {
        this.initSocket();
        this.socket!.emit('join-room', id.toUpperCase());
    }

    async sendFile(file: File) {
        if (!this.dc || this.dc.readyState !== 'open') {
            this.callbacks.onError('Connection not open');
            return;
        }

        this.cancelRequested = false;
        this.activeFile = { name: file.name, size: file.size, mime: file.type };

        this.callbacks.onTransferUpdate({
            status: 'sending',
            progress: 0,
            file: { name: file.name, size: file.size }
        });

        this.dc.send(JSON.stringify({ type: 'meta', name: file.name, size: file.size, mime: file.type }));

        const chunkSize = 64 * 1024;
        let offset = 0;
        let lastUpdateTime = 0;

        while (offset < file.size) {
            if (this.cancelRequested) break;

            if (this.dc.bufferedAmount > 1024 * 1024 * 12) { // 12MB buffer limit
                await new Promise<void>((resolve) => {
                    this.dc!.onbufferedamountlow = () => {
                        this.dc!.onbufferedamountlow = null;
                        resolve();
                    };
                });
            }

            if (this.cancelRequested) break;

            if (this.dc.readyState !== 'open') {
                this.activeFile = null;
                this.callbacks.onError('Connection closed before the file transfer completed.');
                this.callbacks.onTransferUpdate({ status: 'idle', progress: 0 });
                return;
            }

            const chunk = file.slice(offset, offset + chunkSize);
            const buffer = await chunk.arrayBuffer();

            if (this.cancelRequested) break;

            this.dc.send(buffer);
            offset += buffer.byteLength;

            const now = Date.now();
            if (now - lastUpdateTime > 100) {
                this.callbacks.onTransferUpdate({
                    status: 'sending',
                    progress: Math.min(100, (offset / file.size) * 100),
                    file: { name: file.name, size: file.size }
                });
                lastUpdateTime = now;
            }
        }

        if (this.cancelRequested) {
            this.activeFile = null;
            this.callbacks.onTransferUpdate({ status: 'canceled', progress: Math.min(100, (offset / file.size) * 100), file: { name: file.name, size: file.size } });
            return;
        }

        if (this.dc.readyState === 'open') {
            this.dc.send(JSON.stringify({ type: 'eof' }));
            this.activeFile = null;
            this.callbacks.onTransferUpdate({ status: 'complete', progress: 100, file: { name: file.name, size: file.size } });
        }
    }

    cancelTransfer(notifyPeer = true) {
        const canceledFile = this.activeFile || undefined;
        this.cancelRequested = true;
        this.cleanupIncomingTransfer?.();

        if (notifyPeer && this.dc?.readyState === 'open') {
            this.dc.send(JSON.stringify({ type: 'cancel' }));
        }

        this.activeFile = null;
        this.callbacks.onTransferUpdate({ status: 'canceled', progress: 0, file: canceledFile });
    }

    private disconnectPC() {
        if (this.dc) {
            this.dc.close();
            this.dc = null;
        }
        if (this.pc) {
            this.pc.close();
            this.pc = null;
        }
    }

    disconnect() {
        if (this.activeFile) {
            this.cancelTransfer(true);
        }
        this.disconnectPC();
        if (this.socket) {
            if (this.roomId) {
                this.socket.emit('leave-room', this.roomId);
            }
            this.socket.disconnect();
            this.socket = null;
        }
        this.callbacks.onConnectionChange('disconnected');
        this.callbacks.onTransferUpdate({ status: 'idle', progress: 0 });
    }
}
