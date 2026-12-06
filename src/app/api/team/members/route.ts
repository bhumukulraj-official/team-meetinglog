import { requireAuthenticatedActor } from '@/domain/access/guard';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

interface TeamMemberRow {
  id: string;
  display_name: string;
  email: string;
  role: string;
}

export async function GET(request: Request): Promise<Response> {
  try {
    const db = await getDb();
    const actor = await requireAuthenticatedActor(db, request, {
      requireCsrf: false,
      actionForAudit: 'team.members.list',
      resourceForAudit: 'team:members',
    });

    const res = await db.query<TeamMemberRow>(
      `SELECT id, display_name, email, role
       FROM users
       WHERE business_id = $1 AND active = TRUE AND role != 'worker'
       ORDER BY display_name ASC, id ASC`,
      [actor.businessId],
    );

    return jsonResponse(
      {
        members: res.rows.map((row) => ({
          id: row.id,
          displayName: row.display_name,
          email: row.email,
          role: row.role,
        })),
      },
      200,
      request,
    );
  } catch (err) {
    return handleRouteError(err, request);
  }
}
