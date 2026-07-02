import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { Server } from 'socket.io';

async function startServer() {
    const app = express();
    const server = http.createServer(app);
    const io = new Server(server, {
        cors: {
            origin: '*',
        },
    });
    const PORT = 3000;
    io.on('connection', (socket) => {
        console.log('A user connected');
        socket.on('join-room', (roomId) => {
            const room = io.sockets.adapter.rooms.get(roomId);
            const numClients = room ? room.size : 0;
            if (numClients === 0) {
                socket.join(roomId);
                socket.emit('created', roomId);
            } else if (numClients === 1) {
                socket.join(roomId);
                socket.emit('joined', roomId);
                io.to(roomId).emit('ready');
            } else {
                socket.emit('full', roomId);
            }
        });
        socket.on('offer', (roomId, offer) => {
            socket.to(roomId).emit('offer', offer)
        })
        socket.on('answer', (roomId, answer) => {
            socket.to(roomId).emit('answer', answer)
        })
        socket.on('ice-candidate', (roomId, candidate) => {
            socket.to(roomId).emit('ice-candidate', candidate)
        })
        socket.on('leave-room', (roomId) => {
            socket.leave(roomId);
            io.to(roomId).emit('peer-left');
        });
        socket.on('disconnect', () => {
            console.log('A user disconnected');
            for (const roomId of socket.rooms) {
                if (roomId !== socket.id) {
                    socket.to(roomId).emit('peer-left');
                }
            }
        });
    })
    if (process.env.NODE_ENV !== 'production') {
        const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: 'spa',
        });
        app.use(vite.middlewares);
    } else {
        const distPath = path.join(process.cwd(), 'dist');
        app.use(express.static(distPath));
        app.get('*all', (req, res) => {
            res.sendFile(path.join(distPath, 'index.html'));
        });
    }

    server.listen(PORT, '0.0.0.0', () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });

    // kill the server on user interrupt (Ctrl+C)
    if (process.env.NODE_ENV !== 'production') {
        process.on('SIGINT', () => {
            console.log('Shutting down server...');
            server.close(() => {
                console.log('Server closed.');
                process.exit(0);
            });
        });
    }
}

startServer();
