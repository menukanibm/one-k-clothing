import { NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const pool = await getPool();
    const res = await pool.request().query(`
      SELECT
        c.CategoryID,
        c.CategoryName,
        c.Description,
        (
          SELECT COUNT(*)
          FROM dbo.Products p
          WHERE p.CategoryID = c.CategoryID AND p.IsActive = 1
        ) AS ProductCount,
        (
          SELECT TOP 1 p2.ImageUrl
          FROM dbo.Products p2
          WHERE p2.CategoryID = c.CategoryID AND p2.IsActive = 1 AND p2.ImageUrl IS NOT NULL
          ORDER BY p2.CreatedAt DESC
        ) AS SampleImageUrl
      FROM dbo.Categories c
      ORDER BY c.CategoryID
    `);
    return NextResponse.json({ categories: res.recordset });
  } catch (err) {
    console.error('Categories GET error:', err.message);
    return jsonError('Failed to load categories.', 500);
  }
}
