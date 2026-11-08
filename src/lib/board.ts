import type {
    BoardOption as BoardOptions,
} from 'johnny-five';

import {
    Board,
} from 'johnny-five';
import { SerialPort } from 'serialport';

export type {
    Board,
    BoardOptions,
};

const usedPorts = new Set<string>();

async function findPort(): Promise<string> {
    for (let attempt = 0; attempt <= 10; attempt++) {
        const ports = await SerialPort.list();
        const port = ports.find(({ path }) => /usb|acm|^com/i.test(path) && !usedPorts.has(path));
        if (port) {
            usedPorts.add(port.path);
            return port.path;
        }
        if (attempt < 10) {
            await new Promise((resolve) => setTimeout(resolve, 400));
        }
    }
    throw new Error('No connected serial device found');
}

export default async (options: BoardOptions = {}): Promise<Board> => {
    if (options.io || (options.port && typeof options.port !== 'string')) {
        return createBoard(options);
    }

    const path = typeof options.port === 'string' ? options.port : await findPort();
    usedPorts.add(path);
    let serialPort: SerialPort;
    try {
        serialPort = new SerialPort({ path, baudRate: 57600, highWaterMark: 256 });
    } catch (error) {
        usedPorts.delete(path);
        throw error;
    }
    serialPort.once('close', () => usedPorts.delete(path));
    try {
        return await createBoard({ ...options, port: serialPort });
    } catch (error) {
        usedPorts.delete(path);
        if (serialPort.isOpen) {
            await new Promise<void>((resolve, reject) => {
                serialPort.close((closeError) => closeError ? reject(closeError) : resolve());
            });
        }
        throw error;
    }
};

function createBoard(options: BoardOptions): Promise<Board> {
    return new Promise<Board>((resolve, reject) => {
        const board = new Board({ repl: false, ...options });

        board.on('ready', () => {
            resolve(board);
        });

        board.on('fail', ({ message }) => {
            reject(new Error(message));
        });

        board.on('error', (error) => {
            reject(error);
        });
    });
}
