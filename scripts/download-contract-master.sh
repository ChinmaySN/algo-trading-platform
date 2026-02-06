#!/bin/bash

###############################################################################
# Download Angel One Contract Master
# 
# This script downloads the complete instrument master from Angel One
# and saves it to data/angel-one-contract-master.json
#
# Usage:
#   ./download-contract-master.sh
#   
# Or with curl directly:
#   curl -o data/angel-one-contract-master.json \
#     https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json
###############################################################################

set -e

URL="https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json"
OUTPUT_DIR="data"
OUTPUT_FILE="$OUTPUT_DIR/angel-one-contract-master.json"

echo "📥 Downloading Angel One Contract Master..."
echo "URL: $URL"
echo "Output: $OUTPUT_FILE"
echo ""

# Create data directory if it doesn't exist
mkdir -p "$OUTPUT_DIR"

# Download with curl (shows progress)
curl -# -L -o "$OUTPUT_FILE" "$URL"

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Download complete!"
    
    # Get file size
    FILE_SIZE=$(du -h "$OUTPUT_FILE" | cut -f1)
    echo "📁 File size: $FILE_SIZE"
    
    # Count instruments using jq if available
    if command -v jq &> /dev/null; then
        TOTAL=$(jq '. | length' "$OUTPUT_FILE")
        echo "📊 Total instruments: $TOTAL"
        
        # Show breakdown by exchange
        echo ""
        echo "📈 By Exchange:"
        jq -r 'group_by(.exch_seg) | .[] | "\(.[] | .exch_seg | select(. != null)) : \(length)"' "$OUTPUT_FILE" | sort -u | while read line; do
            echo "  $line"
        done
    else
        echo "💡 Install 'jq' to see detailed statistics: brew install jq"
    fi
    
    echo ""
    echo "✨ Contract master ready at: $OUTPUT_FILE"
else
    echo "❌ Download failed!"
    exit 1
fi
