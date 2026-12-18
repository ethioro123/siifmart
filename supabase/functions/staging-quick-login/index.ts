// Keep the former endpoint closed for older clients.
export {};

declare const Deno: {
    serve(handler: () => Response): void;
};

Deno.serve(() => new Response(null, { status: 410 }));
