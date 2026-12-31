# The binary is static (musl), so the image needs nothing else.
FROM scratch
COPY server /server
COPY web /web
EXPOSE 5090
ENTRYPOINT ["/server"]
