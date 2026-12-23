"""Store legacy NPR values as decimal amounts rounded to paisa."""

from alembic import op
import sqlalchemy as sa


revision = "f6a09dfb4d21"
down_revision = "d1742b803a11"
branch_labels = None
depends_on = None


MONEY_COLUMNS = {
    "shops": ("todays_sales", "monthly_revenue", "available_cash", "net_profit_mtd"),
    "products": ("price",),
    "udhaar_customers": ("amount",),
    "bills": ("amount",),
    "transactions": ("amount",),
}


def upgrade():
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    for table, column_names in MONEY_COLUMNS.items():
        columns = {column["name"]: column for column in inspector.get_columns(table)}
        for name in column_names:
            column = columns.get(name)
            if column is None:
                continue
            old_type = column["type"]
            null_count = connection.execute(
                sa.text(f'SELECT COUNT(*) FROM "{table}" WHERE "{name}" IS NULL')
            ).scalar_one()
            if null_count:
                raise RuntimeError(
                    f"Cannot convert {table}.{name}: {null_count} rows have no amount; "
                    "review and repair them before upgrading."
                )
            if isinstance(old_type, sa.Numeric) and old_type.scale == 2 and old_type.precision == 20:
                continue
            with op.batch_alter_table(table) as batch:
                batch.alter_column(
                    name,
                    existing_type=old_type,
                    type_=sa.Numeric(precision=20, scale=2),
                    existing_nullable=column["nullable"],
                    existing_server_default=column.get("default"),
                )
            connection.execute(
                sa.text(
                    f'UPDATE "{table}" SET "{name}" = ROUND("{name}", 2) '
                    f'WHERE "{name}" IS NOT NULL'
                )
            )


def downgrade():
    raise RuntimeError(
        "Legacy float amounts are rounded to paisa and cannot be restored losslessly; "
        "restore a pre-migration backup to downgrade."
    )
