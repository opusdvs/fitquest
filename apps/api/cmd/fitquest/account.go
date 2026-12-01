package main

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	auth "github.com/opusdvs/fitquest/apps/api/internal/auth/app"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
)

func accountCommand(operator auth.Operator, logger *slog.Logger, args []string) int {
	if len(args) != 3 || args[0] != "account" {
		logger.Error("usage: fitquest account <disable|enable|delete> <account-uuid>")
		return 2
	}
	id, err := uuid.Parse(args[2])
	if err != nil || args[2] != id.String() {
		logger.Error("invalid account UUID")
		return 2
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	switch args[1] {
	case "disable":
		err = operator.SetAccountActive(ctx, id, false)
	case "enable":
		err = operator.SetAccountActive(ctx, id, true)
	case "delete":
		err = operator.DeleteAccount(ctx, id)
	default:
		logger.Error("unknown account action")
		return 2
	}
	switch {
	case errors.Is(err, users.ErrNotFound):
		logger.Error("account not found")
	case errors.Is(err, auth.ErrAccountActive):
		logger.Error("disable the account before deleting it")
	case err != nil:
		logger.Error("account operation failed")
	default:
		logger.Info("account operation completed", "action", args[1])
		return 0
	}
	return 1
}
