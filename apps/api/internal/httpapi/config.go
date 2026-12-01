package httpapi

import (
	"errors"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
)

type Config struct {
	origin         string
	secure         bool
	trustedProxies []netip.Prefix
}

var dnsName = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.?$`)

func NewConfig(origin, proxyCIDRs, environment string) (Config, error) {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.User != nil || origin != u.Scheme+"://"+u.Host {
		return Config{}, errors.New("PUBLIC_ORIGIN must be an HTTP(S) origin without a path")
	}
	host := u.Hostname()
	ip, ipErr := netip.ParseAddr(host)
	bracketed := strings.HasPrefix(u.Host, "[")
	if (ipErr != nil && (!dnsName.MatchString(host) || len(host) > 253)) ||
		bracketed != ip.Is6() || ip.Zone() != "" || strings.HasSuffix(u.Host, ":") || u.Port() == "0" {
		return Config{}, errors.New("PUBLIC_ORIGIN has an invalid host or port")
	}
	if port := u.Port(); port != "" {
		addr, err := netip.ParseAddrPort("127.0.0.1:" + port)
		if err != nil || addr.String() != "127.0.0.1:"+port ||
			(u.Scheme == "https" && port == "443") || (u.Scheme == "http" && port == "80") {
			return Config{}, errors.New("PUBLIC_ORIGIN port must match browser origin serialization")
		}
	}
	secure := u.Scheme == "https"
	loopback := host == "localhost" || ip.Unmap().IsLoopback()
	if !secure && !(u.Scheme == "http" && loopback && (environment == "local" || environment == "test")) {
		return Config{}, errors.New("PUBLIC_ORIGIN requires HTTPS, or loopback HTTP in local/test")
	}
	cfg := Config{origin: origin, secure: secure}
	if proxyCIDRs != "" {
		for _, raw := range strings.Split(proxyCIDRs, ",") {
			prefix, err := netip.ParsePrefix(strings.TrimSpace(raw))
			if err != nil {
				return Config{}, errors.New("TRUSTED_PROXY_CIDRS must contain comma-separated CIDR prefixes")
			}
			cfg.trustedProxies = append(cfg.trustedProxies, prefix.Masked())
		}
	}
	return cfg, nil
}
