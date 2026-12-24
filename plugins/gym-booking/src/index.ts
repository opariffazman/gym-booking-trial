import { definePlugin, PluginRouteError, type PluginDescriptor } from "emdash";
import { z } from "astro/zod";
import { book, cancel, createClass } from "./booking";

const id = "gym-booking";
const version = "0.1.0";

export function gymBooking(): PluginDescriptor {
	return { id, version, format: "native", entrypoint: "gym-booking", options: {} };
}

// Loaded inside the handler: astro.config.mjs also imports this file, in Node.
async function database(): Promise<D1Database> {
	const { env } = await import("cloudflare:workers");
	return (env as unknown as { DB: D1Database }).DB;
}

const classRef = z.object({ classId: z.string().uuid() });

export function createPlugin() {
	return definePlugin({
		id,
		version,
		routes: {
			book: {
				// content:read is the lowest role's permission, so any signed-in member can call it.
				permission: "content:read",
				input: classRef,
				handler: async (ctx) => {
					if (!ctx.user) throw PluginRouteError.unauthorized();
					const result = await book(await database(), ctx.input.classId, ctx.user.id);
					if (result === "full") throw PluginRouteError.conflict("This class is full");
					if (result === "unavailable") throw PluginRouteError.notFound("Class not available");
					return { result };
				},
			},
			cancel: {
				permission: "content:read",
				input: classRef,
				handler: async (ctx) => {
					if (!ctx.user) throw PluginRouteError.unauthorized();
					return { cancelled: await cancel(await database(), ctx.input.classId, ctx.user.id) };
				},
			},
			"classes-create": {
				permission: "plugins:manage",
				input: z.object({
					title: z.string().min(1).max(80),
					coach: z.string().min(1).max(80),
					startsAt: z.string().datetime({ offset: true }),
					capacity: z.number().int().min(1).max(500),
				}),
				handler: async (ctx) => createClass(await database(), ctx.input),
			},
		},
	});
}

export default createPlugin;
