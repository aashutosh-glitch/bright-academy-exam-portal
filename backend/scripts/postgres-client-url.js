try {
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash) throw new Error();

  // Preserve the encoding of libpq options while removing the Prisma-only ones from the template.
  url.search = url.search.slice(1).split('&')
    .filter(option => !/^(?:schema|connection_limit|pool_timeout)=/.test(option))
    .join('&');
  console.log(url.href);
} catch {
  console.error('DATABASE_URL must be a PostgreSQL URL.');
  process.exitCode = 1;
}
