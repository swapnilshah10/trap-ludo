//! Tests with a real Postgres need TEST_DATABASE_URL, an address of a
//! throwaway server where databases may be created. Without it they are skipped.

mod counts;
mod fake_google;
mod google;
mod outage;
mod privacy;
mod routes;
mod saving;
mod site;
mod stats;
