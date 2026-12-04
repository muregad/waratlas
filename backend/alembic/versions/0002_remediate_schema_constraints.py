"""Allow unaligned participant side on conflict_belligerents and index brecke_id & border polity_id.

Revision ID: 0002_remediate_schema
Revises: 0001_initial_schema
Create Date: 2026-12-03
"""
from typing import Sequence, Union
from alembic import op

revision: str = "0002_remediate_schema"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
    ALTER TABLE conflict_belligerents
        DROP CONSTRAINT IF EXISTS conflict_belligerents_side_check;
    ALTER TABLE conflict_belligerents
        ADD CONSTRAINT conflict_belligerents_side_check
        CHECK (side IN ('side_a', 'side_b', 'side_c', 'mediator', 'participant'));

    CREATE INDEX IF NOT EXISTS idx_conflicts_brecke
        ON conflicts (brecke_id) WHERE brecke_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_borders_polity
        ON historical_borders (polity_id) WHERE polity_id IS NOT NULL;
    """)


def downgrade() -> None:
    op.execute("""
    DROP INDEX IF EXISTS idx_borders_polity;
    DROP INDEX IF EXISTS idx_conflicts_brecke;
    DELETE FROM conflict_belligerents WHERE side = 'participant';
    ALTER TABLE conflict_belligerents
        DROP CONSTRAINT IF EXISTS conflict_belligerents_side_check;
    ALTER TABLE conflict_belligerents
        ADD CONSTRAINT conflict_belligerents_side_check
        CHECK (side IN ('side_a', 'side_b', 'side_c', 'mediator'));
    """)
