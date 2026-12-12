const { spawn } = require("child_process");

function runCommand(command, args, input) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			stdio: ["pipe", "pipe", "pipe"],
		});

		let stdout = "";
		let stderr = "";

		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("error", reject);

		if (input != null) {
			child.stdin.write(input + "\n");
		}

		child.stdin.end();

		child.on("close", (code, signal) => {
			if (code === 0) {
				resolve({ stdout, stderr });
			} else {
				const error = new Error(
					stderr.trim() || `Command exited with code ${code}`,
				);
				error.code = code;
				error.signal = signal;
				error.stdout = stdout;
				error.stderr = stderr;
				reject(error);
			}
		});
	});
}

function parseServiceId(serviceId) {
	const [manager, ...parts] = serviceId.split(":");

	if (manager === "user" || manager === "system") {
		return {
			manager,
			name: parts.join(":"),
		};
	}

	return {
		manager: "system",
		name: serviceId,
	};
}

function parseSystemctlShow(output) {
	return output.split("\n").reduce((acc, line) => {
		const index = line.indexOf("=");
		if (index === -1) return acc;

		acc[line.slice(0, index)] = line.slice(index + 1);
		return acc;
	}, {});
}

// Read-only commands: never require sudo.
function systemctlReadCommand(manager, args) {
	if (manager === "user") {
		return runCommand("systemctl", ["--user", ...args]);
	}

	return runCommand("systemctl", args);
}

// Service control commands: retain existing sudo behavior.
function systemctlCommand(manager, args, password) {
	if (manager === "user") {
		return runCommand("systemctl", ["--user", ...args]);
	}

	return runCommand("sudo", ["-S", "systemctl", ...args], password);
}

async function getSystemctlShow(serviceId) {
	const { manager, name } = parseServiceId(serviceId);

	const result = await systemctlReadCommand(manager, [
		"show",
		"--property=Id,Description,ActiveState,SubState,UnitFileState,MainPID,MemoryCurrent,CPUUsageNSec,TasksCurrent,FragmentPath",
		name,
	]);

	return parseSystemctlShow(result.stdout);
}

async function runSystemctl(args, password, serviceId) {
	const { manager } = parseServiceId(serviceId);

	const result = await systemctlCommand(manager, args, password);

	return result.stdout;
}

module.exports = {
	runSystemctl,
	getSystemctlShow,
	parseSystemctlShow,
	parseServiceId,
};
