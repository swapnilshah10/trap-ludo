//! Tests with a real Postgres need TEST_DATABASE_URL, an address of a
//! throwaway server where databases may be created. Without it they are skipped.

mod counts;
mod daily;
mod fake_google;
mod fakes;
mod google;
mod outage;
mod play;
mod privacy;
mod rivals;
mod routes;
mod saving;
mod site;
mod stats;
mod upgrade;
