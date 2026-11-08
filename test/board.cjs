"use strict";

const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

let ports = [];
let shouldFail = false;
let lastBoard;
const serialPorts = [];

class MockSerialPort extends EventEmitter {
    constructor(options) {
        super();
        this.options = options;
        this.path = options.path;
        this.isOpen = true;
        serialPorts.push(this);
    }

    static async list() {
        return ports.map((path) => ({ path }));
    }

    close(callback) {
        this.isOpen = false;
        this.emit("close");
        callback();
    }
}

class MockBoard extends EventEmitter {
    constructor(options) {
        super();
        lastBoard = this;
        this.options = options;
        process.nextTick(() => {
            if (shouldFail) {
                this.emit("error", new Error("Connection failed"));
            } else {
                this.emit("ready");
            }
        });
    }
}

const load = Module._load;
Module._load = function(request, parent, isMain) {
    if (request === "johnny-five") return { Board: MockBoard };
    if (request === "serialport") return { SerialPort: MockSerialPort };
    return load.call(this, request, parent, isMain);
};
const connectBoard = require("../src/lib/board").default;
Module._load = load;

async function main() {
    ports = ["/dev/other", "/dev/tty.usbserial-first", "/dev/tty.usbserial-second"];
    const [first, second] = await Promise.all([connectBoard(), connectBoard()]);
    assert.deepEqual(serialPorts.map((port) => port.path), [
        "/dev/tty.usbserial-first",
        "/dev/tty.usbserial-second",
    ]);
    assert.deepEqual(first.options.port.options, {
        path: "/dev/tty.usbserial-first",
        baudRate: 57600,
        highWaterMark: 256,
    });
    assert.equal(second.options.port, serialPorts[1]);
    serialPorts[0].close(() => {});
    serialPorts[1].close(() => {});

    const explicit = await connectBoard({ port: "/dev/custom", repl: true });
    assert.equal(explicit.options.port.path, "/dev/custom");
    assert.equal(explicit.options.repl, true);
    explicit.options.port.close(() => {});

    const providedPort = new MockSerialPort({ path: "/dev/provided" });
    await connectBoard({ port: providedPort });
    assert.equal(lastBoard.options.port, providedPort);
    const io = { name: "test" };
    await connectBoard({ io });
    assert.equal(lastBoard.options.io, io);

    shouldFail = true;
    await assert.rejects(connectBoard({ port: "/dev/error" }), /Connection failed/);
    assert.equal(serialPorts[serialPorts.length - 1].isOpen, false);
    console.log("Board connection tests passed");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
