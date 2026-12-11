# ADR-003: Capacity-Pool Seat Model & Immutable Integer-Cent Price Snapshots

- **Status**: Accepted
- **Context**: Provisional requirements call for ticket availability/capacity management, admin ability to add seats, and correct price snapshots, without specifying numbered seat maps or ticket tiers.
- **Alternatives Considered**:
  1. Pre-generating N individual `Seat` rows per event (heavy write amplification when adding 10,000 seats; unrequested seat-map semantics).
  2. Capacity-pool model (`totalSeats`, `bookedSeats`) on `Event` + immutable `unitPriceCents` / `totalPriceCents` snapshotted onto `Booking`.
- **Decision**: Use capacity-pool integers on `Event` and integer-cent price snapshots on `Booking`.
- **Consequences**: Fast, atomic `addSeats` and `bookTickets` operations; zero floating-point rounding bugs; historical bookings are immune to later event price changes. Adding numbered seats later would require a dedicated `Seat` migration.
