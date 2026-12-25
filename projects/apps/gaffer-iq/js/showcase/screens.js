/**
 * js/showcase/screens.js
 * Layer: showcase data. Written by tools/showcase/screens.js, so change that instead. When the app was
 * photographed, and for each picture (css px): the pinned bar, the phone tab bar, the part that
 * scrolls, how much of it shows at once, and where each chapter starts and drifts to.
 */

export const CAPTURED = {"at":"2026-12-25T01:18:16.978Z","gw":17,"fixture":"Coventry City v Chelsea"};

export const SCREENS = {
  "fixtures": {
    "phone": {
      "width": 390,
      "bar": 38,
      "tabs": 57,
      "view": 565,
      "height": 865,
      "chapters": [
        {
          "label": "The gameweek",
          "from": 0,
          "to": 300
        }
      ]
    },
    "desk": {
      "width": 1080,
      "bar": 52,
      "tabs": 0,
      "view": 668,
      "height": 968,
      "chapters": [
        {
          "label": "The gameweek",
          "from": 0,
          "to": 300
        }
      ]
    }
  },
  "matchup": {
    "desk": {
      "width": 1080,
      "bar": 52,
      "tabs": 0,
      "view": 668,
      "height": 2502,
      "chapters": [
        {
          "label": "The score",
          "from": 0,
          "to": 170
        },
        {
          "label": "Five factors",
          "from": 596,
          "to": 656
        },
        {
          "label": "Attack v defence",
          "from": 994,
          "to": 1254
        },
        {
          "label": "Next ten",
          "from": 1774,
          "to": 1834
        }
      ]
    },
    "phone": {
      "width": 390,
      "bar": 38,
      "tabs": 57,
      "view": 565,
      "height": 3493,
      "chapters": [
        {
          "label": "The score",
          "from": 0,
          "to": 170
        },
        {
          "label": "Five factors",
          "from": 769,
          "to": 829
        },
        {
          "label": "Attack v defence",
          "from": 1368,
          "to": 1628
        },
        {
          "label": "Next ten",
          "from": 2868,
          "to": 2928
        }
      ]
    }
  },
  "ranker": {
    "desk": {
      "width": 1080,
      "bar": 52,
      "tabs": 0,
      "view": 668,
      "height": 2004,
      "chapters": [
        {
          "label": "Top pick",
          "from": 0,
          "to": 60
        },
        {
          "label": "Every player",
          "from": 436,
          "to": 1336
        }
      ]
    },
    "phone": {
      "width": 390,
      "bar": 38,
      "tabs": 57,
      "view": 565,
      "height": 2359,
      "chapters": [
        {
          "label": "Top pick",
          "from": 0,
          "to": 60
        },
        {
          "label": "Every player",
          "from": 894,
          "to": 1794
        }
      ]
    }
  },
  "dashboard": {
    "desk": {
      "width": 1080,
      "bar": 52,
      "tabs": 0,
      "view": 668,
      "height": 2236,
      "chapters": [
        {
          "label": "All 15",
          "from": 114,
          "to": 294
        },
        {
          "label": "Captain",
          "from": 1097,
          "to": 1137
        },
        {
          "label": "Risks",
          "from": 1528,
          "to": 1568
        }
      ]
    },
    "phone": {
      "width": 390,
      "bar": 38,
      "tabs": 57,
      "view": 565,
      "height": 2261,
      "chapters": [
        {
          "label": "All 15",
          "from": 192,
          "to": 372
        },
        {
          "label": "Captain",
          "from": 1225,
          "to": 1265
        },
        {
          "label": "Risks",
          "from": 1656,
          "to": 1696
        }
      ]
    }
  },
  "planner": {
    "desk": {
      "width": 1080,
      "bar": 52,
      "tabs": 0,
      "view": 668,
      "height": 2787,
      "chapters": [
        {
          "label": "Chips",
          "from": 225,
          "to": 265
        },
        {
          "label": "Best move",
          "from": 634,
          "to": 794
        },
        {
          "label": "Captain and XI",
          "from": 1674,
          "to": 1714
        },
        {
          "label": "Sell or hold",
          "from": 1959,
          "to": 2119
        }
      ]
    },
    "phone": {
      "width": 390,
      "bar": 38,
      "tabs": 57,
      "view": 565,
      "height": 6130,
      "chapters": [
        {
          "label": "Chips",
          "from": 341,
          "to": 381
        },
        {
          "label": "Best move",
          "from": 1339,
          "to": 1499
        },
        {
          "label": "Captain and XI",
          "from": 4809,
          "to": 4849
        },
        {
          "label": "Sell or hold",
          "from": 5405,
          "to": 5565
        }
      ]
    }
  }
};
