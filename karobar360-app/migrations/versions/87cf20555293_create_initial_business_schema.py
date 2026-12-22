"""Create the application schema while preserving existing prototype tables."""

from alembic import op
import sqlalchemy as sa

from models import db


revision = "87cf20555293"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    # This baseline also upgrades the original SQLite prototype in place:
    # create_all adds missing tables without dropping existing business records.
    db.metadata.create_all(bind=connection, checkfirst=True)
    inspector = sa.inspect(connection)
    user_columns = {column["name"] for column in inspector.get_columns("users")}
    if "role" not in user_columns:
        op.add_column(
            "users",
            sa.Column("role", sa.String(length=20), nullable=False, server_default="owner"),
        )
    shop_columns = {column["name"] for column in inspector.get_columns("shops")}
    if "currency" not in shop_columns:
        op.add_column(
            "shops",
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="NPR"),
        )
    ensure_relationship("purchases", "supplier_id", "suppliers")
    ensure_relationship("udhaar_customers", "sale_id", "sales")


def ensure_relationship(table, column, target_table):
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    columns = {item["name"] for item in inspector.get_columns(table)}
    foreign_keys = inspector.get_foreign_keys(table)
    has_fk = any(
        fk.get("constrained_columns") == [column]
        and fk.get("referred_table") == target_table
        for fk in foreign_keys
    )
    needs_column = column not in columns
    if not needs_column and has_fk:
        return

    recreate = "always" if connection.dialect.name == "sqlite" else "auto"
    with op.batch_alter_table(table, recreate=recreate) as batch:
        if needs_column:
            batch.add_column(sa.Column(column, sa.Integer(), nullable=True))
        if not has_fk:
            batch.create_foreign_key(
                f"fk_{table}_{column}",
                target_table,
                [column],
                ["id"],
            )


def downgrade():
    raise RuntimeError("The initial schema migration is irreversible; restore a database backup instead.")
