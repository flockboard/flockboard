# Review

## Security
- `src/routes/users.js:23` SQL injection via string interpolation of `q`.

## Performance
- `src/routes/users.js:23` this query is vulnerable to SQL injection, should be parameterized.

## Tests
- `src/routes/users.js:23` no test covers SQL injection on search; also the query interpolates input.

## API compatibility
- Looks fine.
