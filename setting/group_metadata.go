package setting

import (
	"strings"
	"sync/atomic"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

const GroupMetadataOption = "GroupMetadata"

type GroupMetadata struct {
	Name   string `json:"name,omitempty"`
	Vendor string `json:"vendor,omitempty"`
}

var groupMetadata atomic.Value

func ParseGroupMetadata(value string) (map[string]GroupMetadata, error) {
	var groups map[string]GroupMetadata
	if err := common.UnmarshalJsonStr(value, &groups); err != nil || groups == nil {
		return nil, common.NewMessage("Invalid group metadata")
	}
	for identifier, metadata := range groups {
		if identifier == "" || strings.TrimSpace(identifier) != identifier ||
			strings.TrimSpace(metadata.Name) != metadata.Name || utf8.RuneCountInString(metadata.Name) > 128 ||
			strings.ContainsFunc(metadata.Name, unicode.IsControl) {
			return nil, common.NewMessage("Invalid group metadata")
		}
		switch metadata.Vendor {
		case "", "openai", "anthropic", "domestic", "google", "xai", "other":
		default:
			return nil, common.NewMessage("Invalid group metadata")
		}
	}
	return groups, nil
}

func UpdateGroupMetadata(value string) error {
	groups, err := ParseGroupMetadata(value)
	if err != nil {
		return err
	}
	groupMetadata.Store(groups)
	return nil
}

func GetGroupMetadata(identifier string) GroupMetadata {
	groups, _ := groupMetadata.Load().(map[string]GroupMetadata)
	return groups[identifier]
}
