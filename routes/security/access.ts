import z from "zod";
import { ObjectId } from "mongodb";
import { Router } from "@/core/http/router.ts";
import { mayAllowTeamTunnels } from "@/lib/tunnels/tunnels.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { Response } from "@/core/http/response.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import {
  accessOf,
  DEPLOY,
  P_DEPLOY,
  SECRETS,
  SEE,
  SHELL,
  USE,
  VIEW,
} from "@/lib/access/access.ts";
import {
  allowNow,
  grant,
  managedMember,
  managedMembers,
  revoke,
  setSchedule,
  setSharedVariables,
  setTeamTunnels,
  setTunnels,
} from "@/lib/access/grants.ts";
import {
  $accessSchedule,
  $grantKind,
  $grantLevel,
  $grantsInput,
  accessGrantModel,
  memberAccessModel,
} from "@/schemas/security/access.ts";
import {
  serverGroupModel,
  serverModel,
} from "@/schemas/infrastructure/server.ts";
import {
  projectGroupModel,
  projectModel,
} from "@/schemas/applications/project.ts";
import { cloudConnectionModel } from "@/schemas/infrastructure/cloud.ts";

/** Members and their access (PLAN §32.9): the owner manages everyone, a lead their team. */
export default new Router("/api", function access(router) {
  const $params = z.object({ id: $objectId });

  const need = async (req: Request) => {
    const access = await accessOf(req);
    if (!access) throw Response.forbidden("Pick a workspace first");
    return access;
  };
  const manager = async (req: Request) => {
    const access = await need(req);
    if (!access.owner && !access.canInvite) {
      throw Response.forbidden("Only the owner and team leads manage access");
    }
    return access;
  };

  const $schedule = $accessSchedule;
  const $member = z.object({
    _id: z.string(),
    user: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.string().optional(),
    invitedBy: z.string().optional().describe(
      "The lead's name, if not the owner",
    ),
    twoFactor: z.boolean(),
    expiresAt: z.string().optional(),
    schedule: $schedule.optional(),
    overrideUntil: z.string().optional(),
    sharedVariables: z.enum(["view", "edit"]),
    tunnels: z.boolean().describe("May open tunnels (PLAN §38)"),
    teamTunnels: z.boolean().describe(
      "A lead may let the members they invited open tunnels",
    ),
    grants: z.number(),
  });

  /** What the caller may do here: the dashboard shows and hides by it. */
  router.get("/me", function me() {
    const $return = z.object({
      owner: z.boolean(),
      open: z.boolean(),
      opensAt: z.string().optional(),
      canInvite: z.boolean(),
      sharedVariables: z.enum(["view", "edit"]),
      servers: z.array(z.object({
        _id: z.string(),
        see: z.boolean(),
        use: z.boolean(),
        deploy: z.boolean(),
        shell: z.boolean(),
      })),
      projects: z.array(z.object({
        _id: z.string(),
        view: z.boolean(),
        deploy: z.boolean(),
        secrets: z.boolean(),
      })),
      /** Cloud connections shared with a cloud operator (PLAN §33.8). */
      clouds: z.array(z.object({
        _id: z.string(),
        power: z.boolean(),
        launch: z.boolean(),
      })),
    });

    return {
      shape: () => ({ return: $return }),
      handler: async (req) => {
        const access = await need(req);
        if (access.owner) {
          return Response.json({
            owner: true,
            open: true,
            canInvite: true,
            sharedVariables: "edit",
            servers: [],
            projects: [],
            clouds: [],
          });
        }
        return Response.json({
          owner: false,
          open: access.open,
          ...(access.nextOpen ? { opensAt: access.nextOpen } : {}),
          canInvite: access.canInvite,
          sharedVariables: access.sharedVariables,
          servers: [...access.servers].map(([_id, f]) => ({
            _id,
            see: !!(f & SEE),
            use: !!(f & USE),
            deploy: !!(f & DEPLOY),
            shell: !!(f & SHELL),
          })),
          projects: [...access.projects].map(([_id, f]) => ({
            _id,
            view: !!(f & VIEW),
            deploy: !!(f & P_DEPLOY),
            secrets: !!(f & SECRETS),
          })),
          clouds: [...access.clouds].map(([_id, f]) => ({
            _id,
            power: !!(f & 1),
            launch: !!(f & 2),
          })),
        });
      },
    };
  });

  const describeMembers = async (
    members: Awaited<ReturnType<typeof managedMembers>>,
  ) => {
    const ids = members.map((m) => m._id);
    const users = [
      ...members.map((m) => m.user),
      ...members.map((m) => m.createdBy),
    ];
    const [people, settings, counts] = await Promise.all([
      userModel.find({ _id: { $in: users } }, {
        projection: { name: 1, email: 1, twoFactorEnabled: 1 },
      }).toArray() as Promise<
        {
          _id: ObjectId;
          name?: string;
          email: string;
          twoFactorEnabled?: boolean;
        }[]
      >,
      memberAccessModel.find({ _id: { $in: ids } }).toArray(),
      accessGrantModel.aggregate<{ _id: ObjectId; n: number }>([
        { $match: { member: { $in: ids } } },
        { $group: { _id: "$member", n: { $sum: 1 } } },
      ]).toArray(),
    ]);
    const person = (id: ObjectId) => people.find((p) => p._id.equals(id));
    return members.map((m) => {
      const s = settings.find((x) => x._id.equals(m._id));
      const who = person(m.user);
      const inviter = members.some((x) => x.user.equals(m.createdBy))
        ? person(m.createdBy)
        : undefined;
      return {
        _id: m._id,
        user: m.user,
        name: who?.name || who?.email || "Member",
        email: who?.email ?? m.email ?? "",
        ...(m.role ? { role: m.role } : {}),
        ...(inviter ? { invitedBy: inviter.name || inviter.email } : {}),
        twoFactor: !!who?.twoFactorEnabled,
        ...(m.expiresAt ? { expiresAt: m.expiresAt } : {}),
        ...(s?.schedule ? { schedule: s.schedule } : {}),
        ...(s?.overrideUntil && s.overrideUntil > new Date()
          ? { overrideUntil: s.overrideUntil }
          : {}),
        sharedVariables: s?.sharedVariables ?? "view",
        tunnels: !!s?.tunnels,
        teamTunnels: !!s?.teamTunnels,
        grants: counts.find((c) => c._id.equals(m._id))?.n ?? 0,
      };
    });
  };

  router.get("/members", function members() {
    return {
      shape: () => ({ return: z.array($member) }),
      handler: async (req) => {
        const access = await manager(req);
        return Response.json(
          await describeMembers(await managedMembers(access)),
        );
      },
    };
  });

  router.get("/members/:id", function member() {
    const $return = $member.extend({
      access: z.array(z.object({
        _id: z.string(),
        target: z.object({ kind: $grantKind, id: z.string().optional() }),
        name: z.string().describe("The server's, project's or folder's"),
        level: $grantLevel,
        shell: z.boolean().optional(),
        secrets: z.boolean().optional(),
        share: z.boolean().optional(),
        projects: z.boolean().optional(),
        expiresAt: z.string().optional(),
      })),
    });

    return {
      shape: () => ({ params: $params, return: $return }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const access = await manager(req);
        const doc = await managedMember(access, id);
        const [described] = await describeMembers([doc]);
        const grants = await accessGrantModel.find({ member: doc._id }, {
          sort: { createdAt: 1 },
        }).toArray();
        const ids = (kind: string) =>
          grants.filter((g) => g.target.kind === kind && g.target.id).map((g) =>
            g.target.id!
          );
        const [servers, serverFolders, projects, projectFolders, clouds] =
          await Promise.all([
            serverModel.find({ _id: { $in: ids("server") } }, {
              projection: { name: 1 },
            }).toArray(),
            serverGroupModel.find({ _id: { $in: ids("serverFolder") } }, {
              projection: { name: 1 },
            }).toArray(),
            projectModel.find({ _id: { $in: ids("project") } }, {
              projection: { name: 1 },
            }).toArray(),
            projectGroupModel.find({ _id: { $in: ids("projectFolder") } }, {
              projection: { name: 1 },
            }).toArray(),
            cloudConnectionModel.find(
              { _id: { $in: ids("cloudConnection") } },
              {
                projection: { name: 1 },
              },
            ).toArray(),
          ]);
        const named = [
          ...servers,
          ...serverFolders,
          ...projects,
          ...projectFolders,
          ...clouds,
        ];
        return Response.json({
          ...described,
          access: grants.map((g) => ({
            _id: g._id,
            target: g.target,
            name: g.target.kind === "allServers"
              ? "All servers"
              : g.target.kind === "allProjects"
              ? "All projects"
              : named.find((n) => n._id.equals(g.target.id!))?.name ??
                "Removed",
            level: g.level,
            ...(g.shell ? { shell: true } : {}),
            ...(g.secrets ? { secrets: true } : {}),
            ...(g.share ? { share: true } : {}),
            ...(g.projects === false ? { projects: false } : {}),
            ...(g.expiresAt ? { expiresAt: g.expiresAt } : {}),
          })),
        });
      },
    };
  });

  router.post("/members/:id/grants", function grantAccess() {
    return {
      shape: () => ({ params: $params, body: $grantsInput }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { targets, ...rest } = $grantsInput.parse(await bodyAsJson(req));
        await grant(
          req,
          await manager(req),
          id,
          targets.map((target) => ({ ...rest, target })),
        );
        return Response.json({ ok: true });
      },
    };
  });

  router.del("/grants/:id", function revokeAccess() {
    return {
      shape: () => ({ params: $params }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        await revoke(req, await manager(req), id);
        return Response.json({ ok: true });
      },
    };
  });

  router.put("/members/:id/schedule", function setWorkingHours() {
    const $body = z.object({ schedule: $schedule.nullable() });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { schedule } = $body.parse(await bodyAsJson(req));
        await setSchedule(req, await manager(req), id, schedule);
        return Response.json({ ok: true });
      },
    };
  });

  router.put("/members/:id/allowNow", function allowOutsideHours() {
    const $body = z.object({
      hours: z.number().int().min(0).max(24).describe("0 ends it"),
    });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { hours } = $body.parse(await bodyAsJson(req));
        await allowNow(req, await manager(req), id, hours);
        return Response.json({ ok: true });
      },
    };
  });

  router.put(
    "/members/:id/sharedVariables",
    function setSharedVariableAccess() {
      const $body = z.object({ mode: z.enum(["view", "edit"]) });
      return {
        shape: () => ({ params: $params, body: $body }),
        handler: async (req) => {
          const { id } = $params.parse(paramsAsJson(req));
          const { mode } = $body.parse(await bodyAsJson(req));
          const access = await need(req);
          if (!access.owner) {
            throw Response.forbidden("Only the owner can do that");
          }
          await setSharedVariables(req, access, id, mode);
          return Response.json({ ok: true });
        },
      };
    },
  );

  // May open tunnels (PLAN §38.4): the owner, or a lead for the members they
  // invited, if the owner lets them and the lead may open tunnels themselves.
  router.put("/members/:id/tunnels", function setTunnelAccess() {
    const $body = z.object({ allowed: z.boolean() });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { allowed } = $body.parse(await bodyAsJson(req));
        const access = await manager(req);
        if (
          !access.owner &&
          !await mayAllowTeamTunnels(access.tenant, access.user)
        ) {
          throw Response.forbidden(
            "The workspace owner hasn't let you allow tunnels for your team",
          );
        }
        await setTunnels(req, access, id, allowed);
        return Response.json({ ok: true });
      },
    };
  });

  // Whether a lead may allow their team tunnels: the owner's call.
  router.put("/members/:id/teamTunnels", function setTeamTunnelAccess() {
    const $body = z.object({ allowed: z.boolean() });
    return {
      shape: () => ({ params: $params, body: $body }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { allowed } = $body.parse(await bodyAsJson(req));
        const access = await need(req);
        if (!access.owner) {
          throw Response.forbidden("Only the owner can do that");
        }
        const lead = await managedMember(access, id);
        if (lead.role !== "lead") {
          throw Response.badRequest("Only a team lead has a team");
        }
        await setTeamTunnels(req, access, id, allowed);
        return Response.json({ ok: true });
      },
    };
  });
});
