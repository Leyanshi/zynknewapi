package setting

import (
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

const GroupServiceTypesOption = "GroupServiceTypes"

type GroupServiceType string

const (
	GroupServiceSelfOperated GroupServiceType = "self_operated"
	GroupServiceMixed        GroupServiceType = "mixed"
	GroupServiceIntegrated   GroupServiceType = "integrated"
)

var groupServiceTypes = map[string]GroupServiceType{}
var groupServiceTypesMutex sync.RWMutex

func ParseGroupServiceTypes(value string) (map[string]GroupServiceType, error) {
	var groups map[string]GroupServiceType
	if err := common.UnmarshalJsonStr(value, &groups); err != nil || groups == nil {
		return nil, common.NewMessage("Group service types must be a JSON object mapping group names to service types")
	}
	for name, serviceType := range groups {
		if name == "" || strings.TrimSpace(name) != name {
			return nil, common.NewMessage("Group service types must use non-empty group names without surrounding spaces")
		}
		switch serviceType {
		case GroupServiceSelfOperated, GroupServiceMixed, GroupServiceIntegrated:
		default:
			return nil, common.NewMessage("Group service types must be self_operated, mixed, or integrated")
		}
	}
	return groups, nil
}

func UpdateGroupServiceTypes(value string) error {
	groups, err := ParseGroupServiceTypes(value)
	if err != nil {
		return err
	}
	groupServiceTypesMutex.Lock()
	defer groupServiceTypesMutex.Unlock()
	groupServiceTypes = groups
	return nil
}

func GroupServiceTypes2JSONString() string {
	groupServiceTypesMutex.RLock()
	defer groupServiceTypesMutex.RUnlock()
	value, err := common.Marshal(groupServiceTypes)
	if err != nil {
		return "{}"
	}
	return string(value)
}

func GetGroupServiceType(groupName string) GroupServiceType {
	groupServiceTypesMutex.RLock()
	defer groupServiceTypesMutex.RUnlock()
	if serviceType, ok := groupServiceTypes[groupName]; ok {
		return serviceType
	}
	return GroupServiceIntegrated
}
